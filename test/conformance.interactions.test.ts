/// <reference types="node" />
/**
 * The conformance fixtures' interaction cases (`interactions.json`), run through
 * `<openui-renderer>` with the fixture library's custom elements and real DOM events: a click is
 * `button.click()` on the Button's `<button>`, typing sets the Input's `<input>` and dispatches
 * `input`. The same steps and checks as upstream's runners (react-lang's, and lang-core's
 * headless one): the host events in order, the final state, and the tool calls.
 */
import fs from "node:fs";
import { isDeepStrictEqual } from "node:util";
import { afterAll, describe, expect, it } from "vitest";
import "../src/define.js";
import { fixtureDirs, fixtureLibrary, FIXTURES_DIR, readFixture } from "./fixture-library.js";

type Dict = Record<string, unknown>;

const json = (v: unknown) => (v === undefined ? null : JSON.parse(JSON.stringify(v)));
const same = (a: unknown, b: unknown) => isDeepStrictEqual(json(a), json(b));
const str = JSON.stringify;

/** The drawn element of a statement, found by the `statementId` property the renderer sets. */
const drawnStatement = (root: Element, id: string) =>
  [...root.querySelectorAll("*")].find((element) => (element as { statementId?: string }).statementId === id);

const runInteractions = async (program: string, { interactions: steps, expected }: { interactions: Dict[]; expected: Dict }) => {
  const events: Dict[] = [];
  const toolCalls: Dict[] = [];
  const tools: Record<string, (args: Dict) => Promise<unknown>> = {};
  const setTool = (name: string, result: unknown) => {
    tools[name] = async (args) => (toolCalls.push({ tool: name, args: json(args) }), json(result));
  };
  // Tool steps before the first user step apply before the program mounts
  let i = 0;
  for (; i < steps.length && "tool" in steps[i]!; i++) setTool(steps[i]!.tool as string, steps[i]!.result);

  const renderer = document.createElement("openui-renderer");
  renderer.addEventListener("openui-action", (event) => events.push((event as CustomEvent<Dict>).detail));
  renderer.addEventListener("openui-error", (event) => event.preventDefault());
  // As upstream's runners: a few macrotask turns, each followed by the render it scheduled
  const settle = async () => {
    for (let k = 0; k < 5; k++) {
      await new Promise((resolve) => setTimeout(resolve, 0));
      await renderer.settled();
    }
  };
  const diffs: string[] = [];
  try {
    renderer.toolProvider = tools;
    renderer.library = fixtureLibrary;
    renderer.response = program;
    document.body.append(renderer);
    await settle();

    for (; i < steps.length; i++) {
      const step = steps[i]!;
      if ("tool" in step) {
        setTool(step.tool as string, step.result);
        continue;
      }
      const [id, text] = "type" in step ? (step.type as [string, string]) : [step.click as string, ""];
      const drawn = drawnStatement(renderer, id);
      const control = drawn?.shadowRoot?.querySelector<HTMLButtonElement | HTMLInputElement>("type" in step ? "input" : "button");
      if (!control) {
        diffs.push(`step ${i}: nothing drawn for ${id}`);
        break;
      }
      if (control instanceof HTMLInputElement) {
        control.value = text;
        control.dispatchEvent(new Event("input"));
      } else {
        control.click();
      }
      await settle();
    }

    // Each expected event is compared on the keys it lists; null means absent or null
    const want = (expected.events as Dict[]) ?? [];
    const isEventsSame =
      want.length === events.length && want.every((w, k) => Object.entries(w).every(([key, v]) => same(v, events[k]![key])));
    if (!isEventsSame) diffs.push(`events: expected ${str(want)}, got ${str(json(events))}`);
    for (const [key, v] of Object.entries((expected.state as Dict) ?? {})) {
      const got = renderer.handle!.store.get(key);
      if (!same(v, got)) diffs.push(`state ${key}: expected ${str(v)}, got ${str(got)}`);
    }
    // Consecutive identical calls count once
    const calls = toolCalls.filter((call, k) => k === 0 || !same(call, toolCalls[k - 1]));
    if (expected.toolCalls && !same(expected.toolCalls, calls)) {
      diffs.push(`toolCalls: expected ${str(expected.toolCalls)}, got ${str(calls)}`);
    }
  } finally {
    renderer.remove();
  }
  return diffs;
};

const cases = fixtureDirs().flatMap((area) =>
  fixtureDirs(area)
    .filter((name) => fs.existsSync(`${FIXTURES_DIR}/${area}/${name}/interactions.json`))
    .map((name) => `${area}/${name}`),
);

const results: Record<string, { interactions: string; diffs?: string[] }> = {};

describe("OpenUI 1.0 conformance fixtures: interactions, through <openui-renderer>", () => {
  it("finds the twelve interaction cases", () => {
    expect(cases).toHaveLength(12);
  });

  for (const id of cases) {
    it(`interactions: ${id}`, async () => {
      const diffs = await runInteractions(readFixture(id, "input.oui"), JSON.parse(readFixture(id, "interactions.json")));
      results[id] = diffs.length ? { interactions: "fail", diffs } : { interactions: "pass" };
      if (diffs.length) expect.fail(`${id}\n  ${diffs.join("\n  ")}`);
    });
  }

  afterAll(() => {
    const report = process.env["OPENUI_CONFORMANCE_REPORT_INTERACTIONS"];
    if (report) fs.writeFileSync(report, `${JSON.stringify({ interactions: results }, null, 2)}\n`);
  });
});
