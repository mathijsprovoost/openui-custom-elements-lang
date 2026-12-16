/**
 * The replay page before a source is chosen: it explains itself, and there is nothing to play yet.
 * And the example programs beside the program field, and the message about a program with problems.
 */
import { createParser } from "@openuidev/lang-core";
import { beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import page from "../examples/replay/index.html?raw";
import { library } from "../examples/replay/library.js";
import { PROGRAM_EXAMPLES } from "../examples/replay/program-examples.js";
import { URL_SYNTAX } from "../examples/replay/program-problems.js";
import { SAMPLES } from "../examples/replay/samples.js";

/** Without the head, whose stylesheet happy-dom would try to load. */
const MAIN = /<main[\s\S]*<\/main>/.exec(page)?.[0] ?? "";

const find = <T extends HTMLElement>(selector: string): T => {
  const element = document.querySelector<T>(selector);
  if (!element) throw new Error(`No ${selector}`);
  return element;
};

const examples = () => find<HTMLDetailsElement>("#examples");
const howTo = () => find("#how-to");
const outputTitle = () => find("#output-title").textContent;
const play = () => find<HTMLButtonElement>("#play");
const program = () => find<HTMLTextAreaElement>("#program");
const restart = () => find<HTMLButtonElement>("#restart");
const source = () => find<HTMLSelectElement>("#source");

const type = (text: string) => {
  program().value = text;
  program().dispatchEvent(new Event("input"));
};

// The page's script runs once per import, on the document as it is then
beforeEach(async () => {
  document.body.innerHTML = MAIN;
  vi.resetModules();
  await import("../examples/replay/main.js");
});

describe("the replay page", () => {
  it("starts on a disabled option, with the explanation and nothing to play", () => {
    expect(source().selectedOptions[0]?.textContent).toBe("Choose...");
    expect(source().selectedOptions[0]?.disabled).toBe(true);
    expect(howTo().hidden).toBe(false);
    expect(outputTitle()).toBe("How it works");
    expect(program().value).toBe("");
    expect([play().disabled, restart().disabled]).toEqual([true, true]);
  });

  it("links to the source", () => {
    find("#source-link").click();
    expect(document.activeElement).toBe(source());
  });

  it("links to the examples, without opening them", () => {
    find("#examples-link").click();
    expect(document.activeElement).toBe(examples().querySelector("summary"));
    expect(examples().open).toBe(false);
  });

  it("makes way for a source once one is chosen", () => {
    source().value = "recording:0";
    source().dispatchEvent(new Event("change"));
    expect(howTo().hidden).toBe(true);
    expect(outputTitle()).toBe("Rendered");
    expect(program().value).toContain("root = ");
    expect([play().disabled, restart().disabled]).toEqual([false, false]);
  });

  it("plays a pasted program without a source", () => {
    type('root = Stack([text])\ntext = TextContent("Hello")');
    expect(howTo().hidden).toBe(false);
    expect(play().disabled).toBe(false);
    play().click();
    expect(howTo().hidden).toBe(true);
    expect(play().textContent).toBe("Pause");
    expect(program().value).toContain("Hello");
  });

  it("has nothing to play again when the pasted program is removed", () => {
    type("root = Stack([])");
    type(" ");
    expect([play().disabled, restart().disabled]).toEqual([true, true]);
  });

  it("has nothing to play when the program is cleared after a reply, until there is one again", () => {
    find<HTMLInputElement>('input[value="instant"]').checked = true;
    type('root = TextContent("Hello")');
    play().click();
    expect(play().textContent).toBe("Play");
    type("");
    expect([play().disabled, restart().disabled]).toEqual([true, true]);
    type('root = TextContent("Hello again")');
    expect([play().disabled, restart().disabled]).toEqual([false, false]);
  });

  it("can still pause a reply whose program is cleared, but not play it again", () => {
    source().value = "recording:0";
    source().dispatchEvent(new Event("change"));
    play().click();
    type("");
    expect(play().textContent).toBe("Pause");
    expect([play().disabled, restart().disabled]).toEqual([false, true]);
    play().click();
    expect(play().textContent).toBe("Play");
    expect(play().disabled).toBe(true);
  });
});

describe("what the visitor does, announced on the document", () => {
  const listenForActions = () => {
    const actions: unknown[] = [];
    const listen = (event: Event) => actions.push((event as CustomEvent).detail);
    document.addEventListener("visitor-action", listen);
    onTestFinished(() => document.removeEventListener("visitor-action", listen));
    return actions;
  };

  it("names Play, Restart and an example, but not Pause", () => {
    const actions = listenForActions();
    source().value = "recording:0";
    source().dispatchEvent(new Event("change"));
    expect(actions).toEqual([]);
    play().click();
    play().click();
    expect(play().textContent).toBe("Play");
    restart().click();
    examples().querySelector("button")?.click();
    expect(actions).toEqual([{ name: "play" }, { name: "restart" }, { name: "example" }]);
  });

  it("names a follow-up, without its text", () => {
    const actions = listenForActions();
    const act = (type: string) => {
      const detail = { humanFriendlyMessage: "Something private", params: {}, type };
      find("openui-renderer").dispatchEvent(new CustomEvent("openui-action", { bubbles: true, detail }));
    };
    act("open_url");
    expect(actions).toEqual([]);
    act("continue_conversation");
    expect(actions).toEqual([{ name: "follow-up" }]);
  });

  it("names the chosen theme", () => {
    const actions = listenForActions();
    // From the second page on it is defined already, and happy-dom connects it before its radios exist
    const switcher = find("theme-switcher");
    switcher.replaceWith(switcher.cloneNode(true));
    const dark = find<HTMLInputElement>('theme-switcher input[value="dark"]');
    dark.checked = true;
    dark.dispatchEvent(new Event("change", { bubbles: true }));
    expect(actions).toEqual([{ name: "theme", value: "dark" }]);
  });
});

describe("the example programs", () => {
  it.each(PROGRAM_EXAMPLES)("$title: is a complete program without errors", ({ program }) => {
    const { meta, root } = createParser(library.toJSONSchema()).parse(program);
    expect(root).not.toBeNull();
    expect(meta).toMatchObject({ errors: [], incomplete: false, orphaned: [], unresolved: [] });
  });

  it("fills in the program and plays it, without a source", () => {
    source().value = "recording:0";
    source().dispatchEvent(new Event("change"));
    play().click();
    expect(play().textContent).toBe("Pause");

    examples().open = true;
    examples().querySelectorAll("button")[1]?.click();
    expect(program().value).toBe(PROGRAM_EXAMPLES[1]?.program);
    expect(source().value).toBe("");
    expect(find("#request").hidden).toBe(true);
    expect(examples().open).toBe(false);
    expect(play().textContent).toBe("Pause");
    expect(document.activeElement).toBe(play());
  });

  it("makes way for the example on the start screen", () => {
    examples().querySelector("button")?.click();
    expect(howTo().hidden).toBe(true);
    expect(play().disabled).toBe(false);
    expect(play().textContent).toBe("Pause");
  });

  it("closes on Escape and on a press outside it", () => {
    examples().open = true;
    examples().dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    expect(examples().open).toBe(false);
    expect(document.activeElement).toBe(examples().querySelector("summary"));

    examples().open = true;
    examples().querySelector("button")?.dispatchEvent(new Event("pointerdown", { bubbles: true }));
    expect(examples().open).toBe(true);
    program().dispatchEvent(new Event("pointerdown", { bubbles: true }));
    expect(examples().open).toBe(false);
  });
});

describe("the message about a program's problems", () => {
  const message = () => document.querySelector<HTMLElement>('#output [role="alert"]');

  const playAtOnce = (text: string) => {
    find<HTMLInputElement>('input[value="instant"]').checked = true;
    type(text);
    play().click();
  };

  it.each([
    ["plain text", "hello there", "This isn't an OpenUI Lang program."],
    ["no root", 'card = Card("Hi", [])', "There is no root line."],
    ["an unknown root", 'root = Foo("x")', "There is no component named Foo."],
  ])("says that nothing can be drawn: %s", async (_, text, problem) => {
    playAtOnce(text);
    await expect.poll(message).not.toBeNull();
    expect(message()?.textContent).toContain("This program can't be drawn");
    expect(message()?.textContent).toContain(problem);
    expect(message()?.className).toContain("callout--error");
  });

  it.each([
    ["an unknown component", 'root = Stack([a, b])\na = Foo("x")\nb = TextContent("ok")', "no component named Foo"],
    ["an undefined name", 'root = Stack([a, b])\na = TextContent("ok")', "b is used, but never defined."],
    ["an unused name", 'root = Stack([a])\na = TextContent("ok")\nb = TextContent("x")', "b is defined, but never used."],
    ["a missing value", 'root = Stack([a])\na = Stat("Label")', "In a: missing required field"],
    ["an open bracket", 'root = Stack([a])\na = Card("Hi", [', "a bracket or a quote is never closed"],
  ])("says that a part isn't drawn: %s", async (_, text, problem) => {
    playAtOnce(text);
    await expect.poll(message).not.toBeNull();
    expect(message()?.textContent).toContain("Part of this program isn't drawn");
    expect(message()?.textContent).toContain(problem);
    expect(message()?.className).toContain("callout--warning");
  });

  it.each([
    ["OpenUI Lang", "hello"],
    ["root", 'card = Card("Hi", [])'],
  ])("links %s to the syntax", async (link, text) => {
    playAtOnce(text);
    await expect.poll(message).not.toBeNull();
    const anchor = message()?.querySelector("a");
    expect(anchor?.textContent).toBe(link);
    expect(anchor?.href).toBe(URL_SYNTAX);
    expect(anchor?.target).toBe("_blank");
  });

  it("goes away with the next program", async () => {
    playAtOnce("hello");
    await expect.poll(message).not.toBeNull();
    playAtOnce('root = TextContent("ok")');
    expect(message()).toBeNull();
  });

  it.each([...SAMPLES, ...PROGRAM_EXAMPLES])("doesn't show for $title", async ({ program: text }) => {
    playAtOnce(text);
    await document.querySelector("openui-renderer")?.settled();
    await new Promise((resolve) => setTimeout(resolve));
    expect(message()).toBeNull();
  });
});
