/**
 * The replay example's reveal: which items appear once they are in view, and in what order.
 */
import "openui-custom-elements-lang/define";
import { afterEach, describe, expect, it, vi } from "vitest";
import "../examples/replay/components/index.js";
import { library } from "../examples/replay/library.js";

/** happy-dom has no layout, so the tests say what is in view. Set before the imports run. */
const view = vi.hoisted(() => {
  const observed = new Set<Element>();
  let report: (entries: object[]) => void = () => {};
  globalThis.IntersectionObserver = class {
    constructor(callback: (entries: object[]) => void) {
      report = callback;
    }
    observe(element: Element) {
      observed.add(element);
    }
    unobserve(element: Element) {
      observed.delete(element);
    }
  } as unknown as typeof IntersectionObserver;
  return {
    /** Report every observed item, with the share of it that is in view. */
    show: (shareOf: (item: Element & { statementId?: string }) => number, height = 100) => {
      report(
        [...observed].map((target) => {
          const intersectionRatio = shareOf(target);
          return { boundingClientRect: { height }, intersectionRatio, isIntersecting: intersectionRatio > 0, target };
        }),
      );
    },
  };
});

const START = `root = Stack([stats, card, end])
stats = Row([s1, s2])
s1 = Stat("One", "1")
s2 = Stat("Two", "2")
`;
const REST = `card = Card("Book a demo", [form])
form = Form("demo", [name, email], [send])
name = Input("name", "Name")
email = Input("email", "Email")
send = Button("Send", @ToAssistant("Send"), "primary")
end = TextContent("End")
`;

const draw = () => {
  const renderer = document.createElement("openui-renderer");
  renderer.library = library;
  document.body.append(renderer);
  return {
    /** The order of each revealed element, by its statement. */
    revealed: () => {
      const items = [...renderer.querySelectorAll<HTMLElement & { statementId?: string }>('[data-reveal="revealed"]')];
      return Object.fromEntries(
        items.map((item) => [item.statementId, Number(item.style.getPropertyValue("--reveal-order"))]),
      );
    },
    stream: async (response: string, isDone = false) => {
      renderer.streaming = !isDone;
      renderer.response = response;
      await renderer.settled();
    },
  };
};

const all = () => 1;

afterEach(() => {
  document.body.replaceChildren();
  // Forgets the removed items
  view.show(() => 0);
});

describe("items reveal", () => {
  it("in reading order when they come into view together, each container's starting with itself", async () => {
    const { revealed, stream } = draw();
    await stream(START + REST, true);
    expect(revealed()).toEqual({});
    view.show(all);
    expect(revealed()).toEqual({ card: 1, email: 2, end: 2, form: 1, name: 1, s1: 0, s2: 1, send: 3, stats: 0 });
  });

  it("without waiting when they stream in later, and the earlier ones keep their order", async () => {
    const { revealed, stream } = draw();
    await stream(START);
    view.show(all);
    expect(revealed()).toEqual({ s1: 0, s2: 1, stats: 0 });
    await stream(START + REST, true);
    view.show(all);
    expect(revealed()).toMatchObject({ card: 0, end: 1, name: 0, s1: 0, s2: 1, stats: 0 });
  });

  it("only once a fifth of them is in view", async () => {
    const { revealed, stream } = draw();
    await stream(START + REST, true);
    view.show((item) => (item.statementId === "end" ? 0.1 : 0));
    expect(revealed()).toEqual({});
    view.show((item) => (item.statementId === "end" ? 0.2 : 0));
    expect(revealed()).toEqual({ end: 0 });
  });

  it("at once when they are too tall to ever show a fifth", async () => {
    const { revealed, stream } = draw();
    await stream('root = Stack([a])\na = TextContent("A")', true);
    view.show(() => 0.01, innerHeight * 6);
    expect(revealed()).toEqual({ a: 0 });
  });

  it("together with the containers they are in", async () => {
    const { revealed, stream } = draw();
    await stream(START + REST, true);
    view.show((item) => (item.statementId === "name" ? 1 : 0));
    expect(revealed()).toEqual({ card: 0, form: 0, name: 0 });
  });

  it("with at most five steps of waiting", async () => {
    const { revealed, stream } = draw();
    const names = ["a", "b", "c", "d", "e", "f", "g", "h"];
    await stream(`root = Stack([${names.join(", ")}])\n${names.map((n) => `${n} = TextContent("${n}")`).join("\n")}`, true);
    view.show(all);
    expect(revealed()).toEqual({ a: 0, b: 1, c: 2, d: 3, e: 4, f: 5, g: 5, h: 5 });
  });
});
