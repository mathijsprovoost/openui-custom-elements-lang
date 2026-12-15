/**
 * The replay example's row: the places it keeps for items that are still streaming in.
 */
import "openui-custom-elements-lang/define";
import { afterEach, describe, expect, it } from "vitest";
import "../examples/replay/components/index.js";
import { library } from "../examples/replay/library.js";
import { simulateChunks } from "../examples/replay/player.js";

/** Stream a program, and return the row's number of items and placeholders after each chunk. */
const stream = async (program: string) => {
  const renderer = document.createElement("openui-renderer");
  renderer.library = library;
  document.body.append(renderer);
  const count = () => {
    const row = renderer.querySelector("ui-row");
    return [row?.children.length ?? 0, row?.shadowRoot?.querySelectorAll(".row__placeholder").length ?? 0];
  };
  const counts: number[][] = [];
  let response = "";
  renderer.streaming = true;
  for (const { text } of simulateChunks(program)) {
    response += text;
    renderer.response = response;
    await renderer.settled();
    if (JSON.stringify(count()) !== JSON.stringify(counts.at(-1))) counts.push(count());
  }
  renderer.streaming = false;
  await renderer.settled();
  return { counts, end: count(), renderer };
};

afterEach(() => {
  document.body.replaceChildren();
});

describe("a row that streams in", () => {
  it("keeps the place of every stat that is still to come", async () => {
    const { counts, end } = await stream(`root = Stack([row])
row = Row([a, b, c])
a = Stat("A, [with] brackets", "1")
b = Stat("B", "2")
c = Stat("C", "3")`);
    expect(counts).toEqual([
      [0, 0],
      [1, 2],
      [2, 1],
      [3, 0],
    ]);
    expect(end).toEqual([3, 0]);
  });

  it("keeps no place once the reply is complete, when an item never came", async () => {
    const { counts, end } = await stream('root = Stack([row])\nrow = Row([a, b])\na = Card("A", [])');
    expect(counts.at(-1)).toEqual([1, 1]);
    expect(end).toEqual([1, 0]);
  });

  it("keeps none for buttons, which have their own width", async () => {
    const { counts } = await stream('root = Stack([row])\nrow = Row([a, b])\na = Button("A")\nb = Button("B")');
    expect(counts.every(([, placeholders]) => placeholders === 0)).toBe(true);
  });
});
