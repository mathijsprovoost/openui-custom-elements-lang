/**
 * The replay page: pick a recording or a program, and watch it stream into `<openui-renderer>`.
 * Every playback from the start gets a new renderer element, so state starts fresh as it would
 * for a new message. Actions are not sent anywhere: the event log shows what the app would get.
 */
import type { ActionEvent, OpenUIError, OpenUIRendererElement } from "openui-custom-elements-lang";
import "openui-custom-elements-lang/define";
import "./components/index.js";
import { createOption } from "./components/select.js";
import { library } from "./library.js";
import { createPlayer, simulateChunks, type Chunk, type Recording } from "./player.js";
import { SAMPLES } from "./samples.js";
import "./theme-switcher.js";

const LABEL_PAUSE = "Pause";
const LABEL_PLAY = "Play";
const OPTION_PREFIX_RECORDING = "recording:";
const OPTION_PREFIX_SAMPLE = "sample:";
const RENDERER_TAG = "openui-renderer";
const SPEED_INSTANT = "instant";

/** Recordings made by the recorder, in `recordings/` (none until the first one is committed). */
const RECORDINGS = Object.values(
  import.meta.glob<Recording>("./recordings/*.json", { eager: true, import: "default" }),
);

const element = <T extends Element>(selector: string): T => {
  const found = document.querySelector<T>(selector);
  if (!found) throw new Error(`replay: no ${selector} on the page`);
  return found;
};

const eventLog = element<HTMLOListElement>("#event-log");
const output = element<HTMLElement>("#output");
const playButton = element<HTMLButtonElement>("#play");
const programTextarea = element<HTMLTextAreaElement>("#program");
const requestOutput = element<HTMLElement>("#request");
const requestText = element<HTMLElement>("#request-text");
const restartButton = element<HTMLButtonElement>("#restart");
const sourceSelect = element<HTMLSelectElement>("#source");
const speedSelect = element<HTMLSelectElement>("#speed");
const stateOutput = element<HTMLElement>("#state");

/** The program was edited since it was loaded: the next Play loads it again. */
let isEdited = false;
/** The chunks of the selected recording, or null when the textarea's program is streamed. */
let recordedChunks: Chunk[] | null = null;
let renderer = element<OpenUIRendererElement>(RENDERER_TAG);

const log = (text: string) => {
  const item = document.createElement("li");
  item.className = "replay__log-item";
  item.textContent = text;
  eventLog.append(item);
};

const player = createPlayer({
  onText(text, isDone) {
    renderer.response = text;
    renderer.streaming = !isDone;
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

/** A fresh renderer, empty log and state, and the current source loaded from its start. */
const reset = () => {
  const fresh = document.createElement(RENDERER_TAG);
  fresh.library = library;
  renderer.replaceWith(fresh);
  renderer = fresh;
  eventLog.replaceChildren();
  stateOutput.textContent = "{}";
  isEdited = false;
  player.load(recordedChunks ?? simulateChunks(programTextarea.value));
};

const play = () => {
  if (speedSelect.value === SPEED_INSTANT) player.finish();
  else player.play();
};

const selectSource = () => {
  const { value } = sourceSelect;
  const isRecording = value.startsWith(OPTION_PREFIX_RECORDING);
  const index = Number(value.slice((isRecording ? OPTION_PREFIX_RECORDING : OPTION_PREFIX_SAMPLE).length));
  const recording = isRecording ? RECORDINGS[index] : undefined;
  recordedChunks = recording?.chunks ?? null;
  programTextarea.value = recording
    ? recording.chunks.map((chunk) => chunk.text).join("")
    : (SAMPLES[index]?.program ?? "");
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
  RECORDINGS.map((recording) => recording.title),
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

speedSelect.addEventListener("change", () => {
  if (speedSelect.value === SPEED_INSTANT) {
    if (player.isPlaying) player.finish();
    return;
  }
  player.setSpeed(Number(speedSelect.value));
});

output.addEventListener("openui-action", (event) => {
  const { formState, humanFriendlyMessage, type } = (event as CustomEvent<ActionEvent>).detail;
  log(`${type}: ${humanFriendlyMessage}${formState ? ` ${JSON.stringify(formState)}` : ""}`);
});

output.addEventListener("openui-error", (event) => {
  const errors = (event as CustomEvent<OpenUIError[]>).detail;
  for (const error of errors) log(`error${error.statementId ? ` in ${error.statementId}` : ""}: ${error.message}`);
  // Shown in the log: no need for the console too
  if (errors.length > 0) event.preventDefault();
});

output.addEventListener("openui-state-update", (event) => {
  stateOutput.textContent = JSON.stringify((event as CustomEvent<Record<string, unknown>>).detail, null, 2);
});

player.setSpeed(Number(speedSelect.value));
selectSource();
