/**
 * The replay page: pick a recording or a program, and watch it stream into `<openui-renderer>`.
 * Every playback from the start gets a new renderer element, so state starts fresh as it would
 * for a new message. Actions are not sent anywhere: the event log shows what the app would get. A
 * button that asks the assistant something gets its recorded answer below the reply, if there is
 * one, as the next message of the conversation.
 */
import { ACTION_STEPS, BuiltinActionType, type ActionPlan } from "@openuidev/lang-core";
import type { ActionEvent, OpenUIError, OpenUIRendererElement } from "openui-custom-elements-lang";
import "openui-custom-elements-lang/define";
import type { UiButton } from "./components/button.js";
import "./components/index.js";
import { watchScrolling } from "./components/scrolling.js";
import { createOption } from "./components/select.js";
import { library } from "./library.js";
import { createPlayer, simulateChunks, type Chunk } from "./player.js";
import { findAnswer, programOf, RECORDINGS } from "./recordings.js";
import { SAMPLES } from "./samples.js";
import "./theme-switcher.js";

const ATTRIBUTE_UNANSWERED = "data-unanswered";
const LABEL_PAUSE = "Pause";
const LABEL_PLAY = "Play";
const NOTE_NO_ANSWER =
  "There is no recorded answer to this request. In an app, it would go to the model, and the reply would stream in here.";
const OPTION_PREFIX_RECORDING = "recording:";
const OPTION_PREFIX_SAMPLE = "sample:";
const RENDERER_TAG = "openui-renderer";
const SPEED_DEFAULT = "1";
const SPEED_INSTANT = "instant";

/** The recordings to pick as a source: the others answer a button of one of these. */
const SOURCES = RECORDINGS.filter((recording) => recording.follows === undefined);

/** The recording each renderer plays, to find the answers to its buttons. */
const recordingIds = new WeakMap<EventTarget, string>();

const element = <T extends Element>(selector: string): T => {
  const found = document.querySelector<T>(selector);
  if (!found) throw new Error(`replay: no ${selector} on the page`);
  return found;
};

const eventLog = element<HTMLOListElement>("#event-log");
const events = element<HTMLElement>("#events");
const followUps = element<HTMLElement>("#follow-ups");
const output = element<HTMLElement>("#output");
const playButton = element<HTMLButtonElement>("#play");
const programTextarea = element<HTMLTextAreaElement>("#program");
const requestOutput = element<HTMLElement>("#request");
const requestText = element<HTMLElement>("#request-text");
const restartButton = element<HTMLButtonElement>("#restart");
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
/** The selected recording, or undefined for a program. */
let sourceId: string | undefined;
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

/** Mark the buttons whose request has no recorded answer, so a click's note is no surprise. */
const markUnanswered = async (complete: OpenUIRendererElement) => {
  await complete.settled();
  for (const button of complete.querySelectorAll<UiButton>("ui-button")) {
    const request = requestOf(button);
    const isUnanswered = request !== undefined && !findAnswer(recordingIds.get(complete), request);
    button.toggleAttribute(ATTRIBUTE_UNANSWERED, isUnanswered);
  }
};

const player = createPlayer({
  onText(text, isDone) {
    renderer.response = text;
    renderer.streaming = !isDone;
    // Once complete: a request that is still streaming in matches nothing yet
    if (isDone) void markUnanswered(renderer);
  },
  onStateChange() {
    playButton.textContent = player.isPlaying ? LABEL_PAUSE : LABEL_PLAY;
  },
});

/** Show what the user asked above the reply, or nothing for a program that answers no request. */
const showRequest = (request = "") => {
  requestText.textContent = request;
  requestOutput.hidden = request === "";
};

const createRenderer = (recordingId?: string): OpenUIRendererElement => {
  const fresh = document.createElement(RENDERER_TAG);
  fresh.library = library;
  if (recordingId !== undefined) recordingIds.set(fresh, recordingId);
  return fresh;
};

/** A fresh renderer, empty log and state, and the current source loaded from its start. */
const reset = () => {
  const fresh = createRenderer(recordedChunks ? sourceId : undefined);
  sourceRenderer.replaceWith(fresh);
  sourceRenderer = fresh;
  renderer = fresh;
  followUps.replaceChildren();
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

/** Add a request from one of the reply's buttons, and play its answer or say there is none. */
const followUp = (request: string, askedIn: EventTarget | null) => {
  const answer = findAnswer(askedIn ? recordingIds.get(askedIn) : undefined, request);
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
  sourceId = recording?.id;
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

sourceSelect.addEventListener("change", selectSource);

// An edited program streams as typed: it is no longer the recording, nor the reply to its request
programTextarea.addEventListener("input", () => {
  isEdited = true;
  recordedChunks = null;
  sourceProgram = programTextarea.value;
  showRequest();
});

playButton.addEventListener("click", () => {
  if (player.isPlaying) {
    player.pause();
    return;
  }
  if (player.isDone || isEdited) reset();
  play();
});

restartButton.addEventListener("click", () => {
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
  if (type === BuiltinActionType.ContinueConversation) followUp(humanFriendlyMessage, event.target);
});

output.addEventListener("openui-error", (event) => {
  const errors = (event as CustomEvent<OpenUIError[]>).detail;
  for (const error of errors) {
    log(`error${error.statementId ? ` in ${error.statementId}` : ""}: ${error.message}`, true);
  }
  // Shown in the log: no need for the console too
  if (errors.length > 0) event.preventDefault();
});

output.addEventListener("openui-state-update", (event) => {
  stateOutput.textContent = JSON.stringify((event as CustomEvent<Record<string, unknown>>).detail, null, 2);
  // A longer line doesn't resize the box
  stateScrolling.check();
});

player.setSpeed(Number(selectedSpeed()));
selectSource();
