/**
 * The replay example's recordings, played chunk by chunk through its own elements: streaming
 * quality on real model output. No chunk may cause an error or replace an element that an earlier
 * chunk drew, and the reply must work once it is complete.
 */
import type { ActionEvent, OpenUIError } from "openui-custom-elements-lang";
import "openui-custom-elements-lang/define";
import { afterEach, describe, expect, it } from "vitest";
import "../examples/replay/components/index.js";
import { library } from "../examples/replay/library.js";
import { findAnswer, isBackToForm, programOf, RECORDINGS, REQUESTS_BACK_TO_FORM } from "../examples/replay/recordings.js";
import { SAMPLES } from "../examples/replay/samples.js";

const FOLLOW_UPS = RECORDINGS.filter((recording) => recording.follows !== undefined);

const draw = () => {
  const renderer = document.createElement("openui-renderer");
  renderer.library = library;
  document.body.append(renderer);
  return renderer;
};

/** A value that passes the rules a field of this type has in the recordings. */
const validValue = (type: string): string => {
  if (type === "email") return "ada@example.com";
  return type === "number" ? "10" : "Ada";
};

/** Fill in the text fields and selects, so a form's primary button sends its request. */
const fillIn = (renderer: HTMLElement) => {
  for (const field of renderer.querySelectorAll("ui-input")) {
    const input = field.shadowRoot?.querySelector("input");
    if (!input) continue;
    input.value = validValue(input.type);
    input.dispatchEvent(new Event("input"));
  }
  for (const field of renderer.querySelectorAll("ui-select")) {
    const select = field.shadowRoot?.querySelector("select");
    if (!select) continue;
    select.value = [...select.options].at(-1)?.value ?? "";
    select.dispatchEvent(new Event("change"));
  }
};

afterEach(() => {
  document.body.replaceChildren();
});

it("finds the recordings", () => {
  expect(RECORDINGS.length).toBeGreaterThan(0);
});

describe.each(RECORDINGS)("$id", (recording) => {
  const { chunks } = recording;

  it("streams without errors, and keeps every element it draws", async () => {
    const renderer = draw();
    const errors: OpenUIError[] = [];
    renderer.addEventListener("openui-error", (event) => {
      errors.push(...(event as CustomEvent<OpenUIError[]>).detail);
    });
    const seen = new Set<Element>();
    let response = "";
    renderer.streaming = true;
    for (const { text } of chunks) {
      response += text;
      renderer.response = response;
      await renderer.settled();
      for (const element of renderer.querySelectorAll("*")) seen.add(element);
    }
    renderer.streaming = false;
    await renderer.settled();

    expect(errors).toEqual([]);
    expect(seen.size).toBeGreaterThan(0);
    expect([...seen].filter((element) => !renderer.contains(element))).toEqual([]);
  });

  it.runIf(programOf(recording).includes("Button("))("runs the action of its last button", async () => {
    const renderer = draw();
    const actions: ActionEvent[] = [];
    renderer.addEventListener("openui-action", (event) => {
      actions.push((event as CustomEvent<ActionEvent>).detail);
    });
    renderer.response = programOf(recording);
    await renderer.settled();

    const button = [...renderer.querySelectorAll("ui-button")].at(-1);
    button?.shadowRoot?.querySelector("button")?.click();
    await expect.poll(() => actions.length).toBe(1);
  });
});

// Recording the other reply again can change what its buttons send
it.each(FOLLOW_UPS)("$id answers a button of $follows", async (followUp) => {
  const source = RECORDINGS.find(({ id }) => id === followUp.follows);
  const sample = SAMPLES.find(({ request }) => request === followUp.follows);
  const renderer = draw();
  const requests: string[] = [];
  renderer.addEventListener("openui-action", (event) => {
    requests.push((event as CustomEvent<ActionEvent>).detail.humanFriendlyMessage);
  });
  renderer.response = source ? programOf(source) : (sample?.program ?? "");
  await renderer.settled();
  fillIn(renderer);
  await renderer.settled();

  for (const button of renderer.querySelectorAll("ui-button")) button.shadowRoot?.querySelector("button")?.click();
  await expect.poll(() => requests).toContain(followUp.prompt);
  expect(findAnswer(followUp.follows, followUp.prompt)?.id).toBe(followUp.id);
});

const BACK_TO_FORM = Object.entries(REQUESTS_BACK_TO_FORM).flatMap(([id, requests]) =>
  requests.map((request) => ({ id, request })),
);

it.each(BACK_TO_FORM)('a button in the conversation of $id sends "$request"', ({ id, request }) => {
  const source = RECORDINGS.find((recording) => recording.id === id);
  expect(source && programOf(source)).toContain("Form(");
  const senders = RECORDINGS.filter(
    (recording) => recording.follows === id && programOf(recording).includes(`@ToAssistant(${JSON.stringify(request)})`),
  );
  expect(senders).not.toEqual([]);
  for (const sender of senders) expect(isBackToForm(sender.id, request)).toBe(true);
});
