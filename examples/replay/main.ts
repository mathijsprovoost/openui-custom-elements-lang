/**
 * The replay page: pick a recording or a program, and watch it stream into `<openui-renderer>`.
 * Until then, the output explains how the page works.
 * Every playback from the start gets a new renderer element, so state starts fresh as it would
 * for a new message. Actions are not sent anywhere: the event log shows what the app would get. A
 * button that asks the assistant something gets its recorded answer below the reply, if there is
 * one, as the next message of the conversation. One that asks for the form again goes back to it.
 */
import { ACTION_STEPS, BuiltinActionType, type ActionPlan } from "@openuidev/lang-core";
import type { ActionEvent, OpenUIError, OpenUIRendererElement, ParseResult } from "openui-custom-elements-lang";
import "openui-custom-elements-lang/define";
import type { UiButton } from "./components/button.js";
import { focusInView } from "./components/form.js";
import { ICONS } from "./components/icons.js";
import "./components/index.js";
import { watchScrolling } from "./components/scrolling.js";
import { createOption } from "./components/select.js";
import { library } from "./library.js";
import { createPlayer, simulateChunks, type Chunk } from "./player.js";
import { PROGRAM_EXAMPLES, type ProgramExample } from "./program-examples.js";
import { problemsOf, URL_SYNTAX, type Problem } from "./program-problems.js";
import { findAnswer, isBackToForm, programOf, RECORDINGS } from "./recordings.js";
import { SAMPLES } from "./samples.js";
import "./theme-switcher.js";
import { announce } from "./visitor-actions.js";

const ATTRIBUTE_UNANSWERED = "data-unanswered";
const LABEL_PAUSE = "Pause";
const LABEL_PLAY = "Play";
const NOTE_NO_ANSWER =
  "There is no recorded answer to this request. In an app, it would go to the model, and the reply would stream in here.";
const OPTION_PLACEHOLDER = "Choose...";
const OPTION_PREFIX_RECORDING = "recording:";
const OPTION_PREFIX_SAMPLE = "sample:";
const RENDERER_TAG = "openui-renderer";
const SPEED_DEFAULT = "1";
const SPEED_INSTANT = "instant";
const TITLE_NOTHING_DRAWN = "This program can't be drawn";
const TITLE_OUTPUT = "Rendered";
const TITLE_PARTLY_DRAWN = "Part of this program isn't drawn";

/** The recordings to pick as a source: the others answer a button of one of these. */
const SOURCES = RECORDINGS.filter((recording) => recording.follows === undefined);

/** The recording each renderer plays, or a sample's request, to find the answers to its buttons. */
const replyIds = new WeakMap<EventTarget, string>();

const element = <T extends Element>(selector: string): T => {
  const found = document.querySelector<T>(selector);
  if (!found) throw new Error(`replay: no ${selector} on the page`);
  return found;
};

const eventLog = element<HTMLOListElement>("#event-log");
const events = element<HTMLElement>("#events");
const exampleList = element<HTMLUListElement>("#example-list");
const examples = element<HTMLDetailsElement>("#examples");
const examplesLink = element<HTMLAnchorElement>("#examples-link");
const examplesSummary = element<HTMLElement>("#examples > summary");
const followUps = element<HTMLElement>("#follow-ups");
const howTo = element<HTMLElement>("#how-to");
const output = element<HTMLElement>("#output");
const outputTitle = element<HTMLElement>("#output-title");
const playButton = element<HTMLButtonElement>("#play");
const programTextarea = element<HTMLTextAreaElement>("#program");
const requestOutput = element<HTMLElement>("#request");
const requestText = element<HTMLElement>("#request-text");
const restartButton = element<HTMLButtonElement>("#restart");
const sourceLink = element<HTMLAnchorElement>("#source-link");
const sourceSelect = element<HTMLSelectElement>("#source");
const speedControl = element<HTMLFieldSetElement>("#speed");
const speedRadios = [...speedControl.querySelectorAll<HTMLInputElement>("input")];
const stateOutput = element<HTMLElement>("#state");

watchScrolling(events, [eventLog, stateOutput]);
const stateScrolling = watchScrolling(stateOutput, [], () => "State");

/** The program was edited since it was loaded: the next Play loads it again. */
let isEdited = false;
/** The chunks of the selected recording, or null when the textarea's program is streamed. */
let recordedChunks: Chunk[] | null = null;
/** The source's renderer: follow-ups have their own, below it. */
let sourceRenderer = element<OpenUIRendererElement>(RENDERER_TAG);
/** The renderer that is playing: the source's, or the last follow-up's. */
let renderer = sourceRenderer;
/** The selected recording, or a sample's request. Undefined for a program that answers none. */
let sourceId: string | undefined;
/** What the source's renderer last reported, for the message about a program with problems. */
let sourceErrors: OpenUIError[] = [];
let sourceResult: ParseResult | undefined;
/** That message, above the output. */
let problemMessage: HTMLElement | null = null;
/** The source's program, which the textarea shows again after a follow-up's. */
let sourceProgram = "";

const log = (text: string, isError = false) => {
  const item = document.createElement("li");
  item.className = "replay__log-item";
  item.classList.toggle("replay__log-item--error", isError);
  item.textContent = text;
  eventLog.append(item);
};

/** What a button asks the assistant, or undefined when it does something else. */
const requestOf = ({ props }: UiButton): string | undefined => {
  if (props.action === undefined) return props.label;
  const steps = (props.action as Partial<ActionPlan>).steps ?? [];
  return steps.find((step) => step.type === ACTION_STEPS.ToAssistant)?.message;
};

/**
 * Mark the buttons whose request has no recorded answer, so a click's note is no surprise. Not one
 * that submits a form: its click does show something, the errors or the form's values.
 */
const markUnanswered = async (complete: OpenUIRendererElement) => {
  await complete.settled();
  const id = replyIds.get(complete);
  for (const button of complete.querySelectorAll<UiButton>("ui-button")) {
    const request = requestOf(button);
    const isUnanswered = request !== undefined && !findAnswer(id, request) && !isBackToForm(id, request);
    button.toggleAttribute(ATTRIBUTE_UNANSWERED, isUnanswered && !button.isFormSubmit);
  }
};

/** The text of a problem, with its link to the syntax in a new tab: the program stays on the page. */
const createProblem = ({ link, text }: Problem): HTMLElement => {
  const paragraph = document.createElement("p");
  paragraph.className = "callout__description";
  const start = link ? text.indexOf(link) : -1;
  if (!link || start < 0) {
    paragraph.textContent = text;
    return paragraph;
  }
  const anchor = document.createElement("a");
  anchor.className = "text-link text-hover-underline";
  anchor.href = URL_SYNTAX;
  anchor.rel = "noreferrer";
  anchor.target = "_blank";
  anchor.textContent = link;
  paragraph.append(text.slice(0, start), anchor, text.slice(start + link.length));
  return paragraph;
};

/** Say above the output what is wrong with the program. An alert, so a screen reader reads it out. */
const showProblems = (title: string, problems: Problem[], variant: "error" | "warning") => {
  problemMessage?.remove();
  const icon = document.createElement("span");
  icon.className = "callout__icon icon";
  icon.ariaHidden = "true";
  icon.innerHTML = variant === "error" ? ICONS.warningCircle : ICONS.warning;
  const heading = document.createElement("p");
  heading.className = "callout__title";
  heading.textContent = title;
  const text = document.createElement("div");
  text.className = "callout__text";
  text.append(heading, ...problems.map(createProblem));
  problemMessage = document.createElement("div");
  problemMessage.className = `callout callout--${variant}`;
  problemMessage.role = "alert";
  problemMessage.append(icon, text);
  sourceRenderer.before(problemMessage);
};

/** Check the source's program once it is complete and drawn. */
const checkProgram = async (complete: OpenUIRendererElement) => {
  await complete.settled();
  if (complete !== sourceRenderer) return;
  const problems = problemsOf(sourceResult, sourceErrors);
  if (problems.length === 0) return;
  if (complete.childElementCount === 0) showProblems(TITLE_NOTHING_DRAWN, problems, "error");
  else showProblems(TITLE_PARTLY_DRAWN, problems, "warning");
};

const player = createPlayer({
  onText(text, isDone) {
    renderer.response = text;
    renderer.streaming = !isDone;
    // Once complete: a request that is still streaming in matches nothing yet
    if (!isDone) return;
    void markUnanswered(renderer);
    void checkProgram(renderer);
  },
  onStateChange() {
    playButton.textContent = player.isPlaying ? LABEL_PAUSE : LABEL_PLAY;
    updateControls();
  },
});

/** Show what the user asked above the reply, or nothing for a program that answers no request. */
const showRequest = (request = "") => {
  requestText.textContent = request;
  requestOutput.hidden = request === "";
};

const createRenderer = (replyId?: string): OpenUIRendererElement => {
  const fresh = document.createElement(RENDERER_TAG);
  fresh.library = library;
  if (replyId !== undefined) replyIds.set(fresh, replyId);
  return fresh;
};

/** An empty program can't be played. What is still streaming can be paused, though. */
const updateControls = () => {
  const isEmpty = programTextarea.value.trim() === "";
  playButton.disabled = isEmpty && !player.isPlaying;
  restartButton.disabled = isEmpty;
};

/** A fresh renderer, empty log and state, and the current source loaded from its start. */
const reset = () => {
  howTo.hidden = true;
  outputTitle.textContent = TITLE_OUTPUT;
  const fresh = createRenderer(sourceId);
  sourceRenderer.replaceWith(fresh);
  sourceRenderer = fresh;
  renderer = fresh;
  followUps.replaceChildren();
  problemMessage?.remove();
  sourceErrors = [];
  sourceResult = undefined;
  programTextarea.value = sourceProgram;
  eventLog.replaceChildren();
  stateOutput.textContent = "{}";
  isEdited = false;
  player.load(recordedChunks ?? simulateChunks(sourceProgram));
};

/** The value of the checked speed: a factor, or `SPEED_INSTANT`. */
const selectedSpeed = () => speedRadios.find((radio) => radio.checked)?.value ?? SPEED_DEFAULT;

const play = () => {
  if (selectedSpeed() === SPEED_INSTANT) player.finish();
  else player.play();
};

const createRequest = (request: string): HTMLElement => {
  const label = document.createElement("span");
  label.className = "replay__request-label";
  label.textContent = "Request";
  const text = document.createElement("span");
  text.textContent = request;
  const paragraph = document.createElement("p");
  paragraph.className = "replay__request";
  paragraph.append(label, text);
  return paragraph;
};

/**
 * Scroll to the source's form and move the focus there. To its card, not to a field: a focused text
 * field opens the keyboard on a phone.
 */
const goToForm = () => {
  const form = sourceRenderer.querySelector<HTMLElement>("ui-form");
  const target = form?.closest<HTMLElement>("ui-card") ?? form;
  if (!target) return;
  target.tabIndex = -1;
  // Only for now: while it is focusable, a click on its text would focus it too
  target.addEventListener("blur", () => target.removeAttribute("tabindex"), { once: true });
  target.focus({ preventScroll: true });
  target.scrollIntoView({ block: "start" });
};

/**
 * Add a request from one of the reply's buttons, and play its answer or say there is none. A
 * request for the form goes back to it instead.
 */
const followUp = (request: string, askedIn: EventTarget | null) => {
  const id = askedIn ? replyIds.get(askedIn) : undefined;
  if (isBackToForm(id, request)) {
    goToForm();
    return;
  }

  const answer = findAnswer(id, request);
  const turn = document.createElement("div");
  turn.className = "replay__follow-up";
  turn.append(createRequest(request));

  if (!answer) {
    const note = document.createElement("p");
    note.className = "replay__note";
    note.role = "status";
    turn.append(note);
    followUps.append(turn);
    // Filled once it is in the page, or a screen reader doesn't announce it
    requestAnimationFrame(() => {
      note.textContent = NOTE_NO_ANSWER;
      turn.scrollIntoView({ block: "nearest" });
    });
    return;
  }

  // An answer that is still streaming is shown in full: the player plays one at a time
  player.finish();
  renderer = createRenderer(answer.id);
  turn.classList.add("replay__follow-up--answer");
  turn.append(renderer);
  followUps.append(turn);
  // An edit that hasn't been played yet stays
  if (!isEdited) programTextarea.value = programOf(answer);
  player.load(answer.chunks);
  turn.scrollIntoView({ block: "start" });
  play();
};

const selectSource = () => {
  const { value } = sourceSelect;
  const isRecording = value.startsWith(OPTION_PREFIX_RECORDING);
  const index = Number(value.slice((isRecording ? OPTION_PREFIX_RECORDING : OPTION_PREFIX_SAMPLE).length));
  const recording = isRecording ? SOURCES[index] : undefined;
  recordedChunks = recording?.chunks ?? null;
  sourceId = recording ? recording.id : SAMPLES[index]?.request;
  sourceProgram = recording ? programOf(recording) : (SAMPLES[index]?.program ?? "");
  showRequest(recording ? recording.prompt : SAMPLES[index]?.request);
  reset();
};

const addOptions = (label: string, prefix: string, titles: string[]) => {
  if (titles.length === 0) return;
  const group = document.createElement("optgroup");
  group.label = label;
  // The legend is what a customizable select shows; other browsers read the label
  const legend = document.createElement("legend");
  const legendText = document.createElement("span");
  legendText.className = "text-ellipsis";
  legendText.textContent = label;
  legend.append(legendText);
  group.append(legend, ...titles.map((title, i) => createOption(title, `${prefix}${i}`)));
  sourceSelect.append(group);
};

const placeholderOption = createOption(OPTION_PLACEHOLDER, "");
placeholderOption.disabled = true;
sourceSelect.append(placeholderOption);
addOptions(
  "Recordings",
  OPTION_PREFIX_RECORDING,
  SOURCES.map((recording) => recording.title),
);
addOptions(
  "Programs, streamed at a steady pace",
  OPTION_PREFIX_SAMPLE,
  SAMPLES.map((sample) => sample.title),
);

// A select skips a disabled option when it picks its first one by itself
sourceSelect.value = "";

sourceSelect.addEventListener("change", selectSource);

/** Let a link move the focus to `control`. As in the error summary, the ring shows after a mouse click too. */
const linkToControl = (link: HTMLAnchorElement, control: HTMLElement) => {
  link.addEventListener("click", (event) => {
    event.preventDefault();
    focusInView(control, control.closest<HTMLElement>(".form-field") ?? control, { focusVisible: true });
  });
};

linkToControl(examplesLink, examplesSummary);
linkToControl(sourceLink, sourceSelect);

/** An edited program streams as typed: it is no longer the recording, nor the reply to its request. */
const onProgramEdited = () => {
  isEdited = true;
  recordedChunks = null;
  sourceId = undefined;
  sourceProgram = programTextarea.value;
  showRequest();
  updateControls();
};

programTextarea.addEventListener("input", onProgramEdited);

/** Put an example in the program field and play it, as if it was pasted there. */
const playExample = ({ program }: ProgramExample) => {
  sourceSelect.value = "";
  programTextarea.value = program;
  programTextarea.scrollTop = 0;
  onProgramEdited();
  examples.open = false;
  reset();
  play();
  playButton.focus();
};

const createExample = (example: ProgramExample): HTMLLIElement => {
  const title = document.createElement("span");
  title.className = "program-examples__title text-hover-underline";
  title.textContent = example.title;
  const description = document.createElement("span");
  description.className = "program-examples__description";
  description.textContent = example.description;
  const button = document.createElement("button");
  button.className = "program-examples__entry";
  button.type = "button";
  button.append(title, description);
  button.addEventListener("click", () => {
    announce({ name: "example" });
    playExample(example);
  });
  const item = document.createElement("li");
  item.append(button);
  return item;
};

exampleList.append(...PROGRAM_EXAMPLES.map(createExample));

// The open list covers the program, so it closes as a menu does: on Escape, on a press outside it,
// and when the focus moves on
examples.addEventListener("keydown", (event) => {
  if (event.key !== "Escape" || !examples.open) return;
  examples.open = false;
  examplesSummary.focus();
});

document.addEventListener("pointerdown", (event) => {
  if (!examples.contains(event.target as Node)) examples.open = false;
});

examples.addEventListener("focusout", ({ relatedTarget }) => {
  // Null when the window loses the focus: the list stays
  if (relatedTarget && !examples.contains(relatedTarget as Node)) examples.open = false;
});

playButton.addEventListener("click", () => {
  if (player.isPlaying) {
    player.pause();
    return;
  }
  announce({ name: "play" });
  if (player.isDone || isEdited) reset();
  play();
});

restartButton.addEventListener("click", () => {
  announce({ name: "restart" });
  reset();
  play();
});

speedControl.addEventListener("change", () => {
  if (selectedSpeed() === SPEED_INSTANT) {
    if (player.isPlaying) player.finish();
    return;
  }
  player.setSpeed(Number(selectedSpeed()));
});

output.addEventListener("openui-action", (event) => {
  const { formState, humanFriendlyMessage, type } = (event as CustomEvent<ActionEvent>).detail;
  log(`${type}: ${humanFriendlyMessage}${formState ? ` ${JSON.stringify(formState)}` : ""}`);
  if (type !== BuiltinActionType.ContinueConversation) return;
  announce({ name: "follow-up" });
  followUp(humanFriendlyMessage, event.target);
});

output.addEventListener("openui-error", (event) => {
  const errors = (event as CustomEvent<OpenUIError[]>).detail;
  if (event.target === sourceRenderer) sourceErrors = errors;
  for (const error of errors) {
    log(`error${error.statementId ? ` in ${error.statementId}` : ""}: ${error.message}`, true);
  }
  // Shown in the log: no need for the console too
  if (errors.length > 0) event.preventDefault();
});

output.addEventListener("openui-parse-result", (event) => {
  if (event.target !== sourceRenderer) return;
  sourceResult = (event as CustomEvent<ParseResult | null>).detail ?? undefined;
});

output.addEventListener("openui-state-update", (event) => {
  stateOutput.textContent = JSON.stringify((event as CustomEvent<Record<string, unknown>>).detail, null, 2);
  // A longer line doesn't resize the box
  stateScrolling.check();
});

player.setSpeed(Number(selectedSpeed()));
