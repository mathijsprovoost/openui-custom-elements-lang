/**
 * The replay example's table: which columns align to the end, as numbers do.
 */
import "openui-custom-elements-lang/define";
import { afterEach, describe, expect, it } from "vitest";
import "../examples/replay/components/index.js";
import { library } from "../examples/replay/library.js";

/** For the header and each row, whether the cell below "Value" is aligned as a number. */
const alignment = async (cells: (number | string)[], nth = 1) => {
  const renderer = document.createElement("openui-renderer");
  renderer.library = library;
  const rows = cells.map((cell) => (nth === 0 ? [cell, "Name"] : ["Name", cell]));
  const columns = nth === 0 ? ["Value", "Name"] : ["Name", "Value"];
  renderer.response = `root = Stack([table])\ntable = Table(${JSON.stringify(columns)}, ${JSON.stringify(rows)})`;
  document.body.append(renderer);
  await renderer.settled();
  const trs = [...(renderer.querySelector("ui-table")?.shadowRoot?.querySelectorAll("tr") ?? [])];
  return trs.map((tr) => tr.children[nth]?.classList.contains("table__cell--number"));
};

afterEach(() => {
  document.body.replaceChildren();
});

describe("a table column", () => {
  it.each([
    ["numbers", [5, 49.5]],
    ["numbers as text", ["4,210", "12 160", "1.234,56", "2026"]],
    ["estimates and changes", ["~5,300", "+34.9%", "-780", "−41%"]],
    ["amounts", ["$48.2k", "€ 1,200", "-$5", "12 €"]],
    ["numbers with an empty cell, a dash and one that is streaming in", ["4,210", "", "-", "+"]],
    ["a number cut off after its separator", ["4,210", "3,"]],
  ])("aligns %s to the end, header included", async (_, cells) => {
    expect(await alignment(cells)).toEqual([true, ...cells.map(() => true)]);
  });

  it.each([
    ["text", ["Low", "High"]],
    ["numbers and text", [100, "On request"]],
    ["dates", ["2026-12-15", "15/12/2026", "15.12.2026"]],
    ["ranges", ["1-10", "11-50"]],
    ["a number with more text", ["+1,820 (+15%)", "3 steps"]],
    ["nothing yet", ["", "-"]],
  ])("leaves %s at the start", async (_, cells) => {
    expect(await alignment(cells)).toEqual([false, ...cells.map(() => false)]);
  });

  it("leaves the first one at the start, because it names the rows", async () => {
    expect(await alignment(["1", "2"], 0)).toEqual([false, false, false]);
  });
});
