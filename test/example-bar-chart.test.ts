/**
 * The replay example's bar chart: its scale, its values as text, and how it streams in.
 */
import "openui-custom-elements-lang/define";
import { afterEach, describe, expect, it } from "vitest";
import "../examples/replay/components/index.js";
import { library } from "../examples/replay/library.js";
import { simulateChunks } from "../examples/replay/player.js";

const mount = () => {
  const renderer = document.createElement("openui-renderer");
  renderer.library = library;
  document.body.append(renderer);
  return renderer;
};

const query = (renderer: Element, selector: string) => [
  ...(renderer.querySelector("ui-bar-chart")?.shadowRoot?.querySelectorAll<HTMLElement>(selector) ?? []),
];

const texts = (renderer: Element, selector: string) => query(renderer, selector).map((element) => element.textContent);

const draw = async (args: string) => {
  const renderer = mount();
  renderer.response = `root = Stack([chart])\nchart = BarChart(${args})`;
  await renderer.settled();
  return renderer;
};

const bars = (renderer: Element) =>
  query(renderer, ".bar-chart__bar").map(({ style }) => [style.insetInlineStart, style.inlineSize]);

afterEach(() => {
  document.body.replaceChildren();
});

describe("a bar chart", () => {
  it("scales its bars to the largest value, and shows each value with its prefix and suffix", async () => {
    const renderer = await draw('["W1", "W2"], [{name: "Revenue", values: [5.5, 11]}], "Weekly", "$", "k"');
    expect(bars(renderer)).toEqual([
      ["0%", "50%"],
      ["0%", "100%"],
    ]);
    expect(texts(renderer, ".bar-chart__value")).toEqual(["$5.5k", "$11k"]);
    expect(texts(renderer, ".bar-chart__label")).toEqual(["W1", "W2"]);
    expect(texts(renderer, ".bar-chart__title")).toEqual(["Weekly"]);
  });

  it("draws a negative value from zero the other way, with its sign before the prefix", async () => {
    const renderer = await draw('["A", "B", "C"], [{name: "Change", values: [1500, -500, 0]}], "", "$"');
    expect(bars(renderer).slice(0, 2)).toEqual([
      ["25%", "75%"],
      ["0%", "25%"],
    ]);
    expect(texts(renderer, ".bar-chart__value")).toEqual(["$1,500", "-$500", "$0"]);
    expect(query(renderer, ".bar-chart__bar--empty")).toHaveLength(1);
  });

  it("draws no bars when every value is zero", async () => {
    const renderer = await draw('["A", "B"], [{name: "N", values: [0, 0]}]');
    expect(bars(renderer)).toEqual([
      ["0%", "0%"],
      ["0%", "0%"],
    ]);
  });

  it("says when a label has no value, and keeps a value without a label", async () => {
    const missing = await draw('["A", "B"], [{name: "N", values: [1]}]');
    expect(texts(missing, ".bar-chart__value")).toEqual(["1", "No data"]);
    missing.remove();
    const extra = await draw('["A"], [{name: "N", values: [1, 2]}]');
    expect(texts(extra, ".bar-chart__value")).toEqual(["1", "2"]);
  });

  it("names two series in a legend and with each value, and a single one nowhere", async () => {
    const two = await draw('["A"], [{name: "Now", values: [2]}, {name: "Before", values: [1]}]');
    expect(texts(two, ".bar-chart__legend-name")).toEqual(["Now", "Before"]);
    expect(texts(two, ".bar-chart__value")).toEqual(["Now: 2", "Before: 1"]);
    two.remove();
    const one = await draw('["A"], [{name: "Now", values: [2]}]');
    expect(query(one, ".bar-chart__legend")[0]?.hidden).toBe(true);
    expect(texts(one, ".bar-chart__value")).toEqual(["2"]);
  });

  it("is named by its series when it has no title", async () => {
    const untitled = await draw('["A"], [{name: "Now", values: [2]}, {name: "Before", values: [1]}]');
    expect(query(untitled, ".bar-chart")[0]?.ariaLabel).toBe("Now, Before");
    untitled.remove();
    const titled = await draw('["A"], [{name: "Now", values: [2]}], "Weekly"');
    expect(query(titled, ".bar-chart")[0]?.ariaLabel).toBeNull();
  });

  it("keeps its rows and bars while it streams in, and shows no missing value until the end", async () => {
    const renderer = mount();
    const seen = new Set<HTMLElement>();
    const shown = new Set<string | null>();
    let response = "";
    renderer.streaming = true;
    const program = `root = Stack([chart])
chart = BarChart(["A", "B", "C"], [{name: "Now", values: [10, 20, 40]}, {name: "Before", values: [5, 10]}])`;
    for (const { text } of simulateChunks(program)) {
      response += text;
      renderer.response = response;
      await renderer.settled();
      for (const element of query(renderer, ".bar-chart__row, .bar-chart__bar")) seen.add(element);
      for (const text of texts(renderer, ".bar-chart__number")) shown.add(text);
    }
    expect(shown).not.toContain("No data");
    expect(query(renderer, ".bar-chart--streaming")).toHaveLength(1);
    renderer.streaming = false;
    await renderer.settled();
    expect(query(renderer, ".bar-chart--streaming")).toHaveLength(0);

    const left = query(renderer, ".bar-chart__row, .bar-chart__bar");
    expect(left).toHaveLength(3 + 6);
    expect([...seen].filter((element) => !left.includes(element))).toEqual([]);
    expect(texts(renderer, ".bar-chart__number").at(-1)).toBe("No data");
  });
});
