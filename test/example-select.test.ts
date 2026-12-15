/**
 * The replay example's select: whether its placeholder can be picked again.
 */
import "openui-custom-elements-lang/define";
import { afterEach, expect, it } from "vitest";
import "../examples/replay/components/index.js";
import { library } from "../examples/replay/library.js";

const draw = async (rules: string) => {
  const renderer = document.createElement("openui-renderer");
  renderer.library = library;
  renderer.response = `root = Stack([form])
form = Form("team", [size], [send])
size = Select("size", "Team size", ["1-10", "11-50"], "Pick one"${rules})
send = Button("Send", @ToAssistant("Send"), "primary")`;
  let state = "";
  renderer.addEventListener("openui-state-update", (event) => {
    state = JSON.stringify((event as CustomEvent<unknown>).detail);
  });
  document.body.append(renderer);
  await renderer.settled();
  const select = renderer.querySelector("ui-select")?.shadowRoot?.querySelector("select");
  if (!select) throw new Error("No select");
  return {
    pick: async (value: string) => {
      select.value = value;
      select.dispatchEvent(new Event("change"));
      await renderer.settled();
    },
    select,
    state: () => state,
  };
};

afterEach(() => {
  document.body.replaceChildren();
});

it("disables the placeholder of a required select only", async () => {
  const required = await draw(", {required: true}");
  expect([...required.select.options].map((option) => option.disabled)).toEqual([true, false, false]);
  const optional = await draw("");
  expect([...optional.select.options].map((option) => option.disabled)).toEqual([false, false, false]);
});

it("clears an optional select when its placeholder is picked", async () => {
  const { pick, select, state } = await draw("");
  await pick("11-50");
  expect(state()).toContain('"11-50"');
  await pick("");
  expect(select.value).toBe("");
  expect(state()).not.toContain('"11-50"');
});
