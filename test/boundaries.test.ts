import type { OpenUIError } from "@openuidev/lang-core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod/v4";
import { createLibrary, createRenderer, defineComponent, type OpenUIHandle, type Renderer } from "../src/index.js";
import { Stack, Text } from "./elements.js";

/** Throws in its props setter while its text is "boom". */
class TestFragile extends HTMLElement {
  openui?: OpenUIHandle;
  #props: Record<string, unknown> = {};

  get props() {
    return this.#props;
  }

  set props(value: Record<string, unknown>) {
    if (value["text"] === "boom") throw new Error("fragile: boom");
    this.#props = value;
    this.textContent = String(value["text"]);
  }
}

/** Throws in its constructor. */
class TestBroken extends HTMLElement {
  constructor() {
    super();
    throw new Error("broken: constructor");
  }
}

customElements.define("test-fragile", TestFragile);
customElements.define("test-broken", TestBroken);

const Fragile = defineComponent({
  name: "Fragile",
  props: z.object({ text: z.string() }),
  description: "Fragile",
  component: "test-fragile",
});

const Broken = defineComponent({
  name: "Broken",
  props: z.object({ text: z.string() }),
  description: "Broken",
  component: "test-broken",
});

/** Throws in its `openui.subscribe` listener once streaming ends. */
class TestListener extends HTMLElement {
  openui?: OpenUIHandle;
  #unsubscribe = () => {};

  connectedCallback() {
    this.#unsubscribe = this.openui!.subscribe(() => {
      if (!this.openui!.isStreaming) throw new Error("listener: boom");
    });
  }

  disconnectedCallback() {
    this.#unsubscribe();
  }
}

customElements.define("test-listener", TestListener);

const Listener = defineComponent({
  name: "Listener",
  props: z.object({ text: z.string() }),
  description: "Listener",
  component: "test-listener",
});

const FragileLate = defineComponent({
  name: "FragileLate",
  props: z.object({ text: z.string() }),
  description: "Fragile, and defined by the test that needs it",
  component: "test-fragile-late",
});

const library = createLibrary({
  components: [Stack, Text, Fragile, FragileLate, Broken, Listener],
  root: "Stack",
});

let renderer: Renderer | null = null;
let container: HTMLElement;
let errors: OpenUIError[][] = [];

const render = async (response: string, isStreaming = false) => {
  container = document.createElement("div");
  document.body.append(container);
  errors = [];
  renderer = createRenderer(container, { library, response, isStreaming }, { onError: (e) => errors.push(e) });
  await renderer.settled();
};

const update = async (response: string, isStreaming = false) => {
  renderer!.update({ response, isStreaming });
  await renderer!.settled();
  // The runtime reports a boundary's change in a microtask after the commit
  await Promise.resolve();
};

const lastErrors = () => errors.at(-1) ?? [];

afterEach(() => {
  renderer?.destroy();
  renderer = null;
  container?.remove();
});

describe("error boundaries", () => {
  it("keeps the last good props when the props setter throws, and reports the component", async () => {
    await render('root = Stack([f, t])\nf = Fragile("fine")\nt = Text("sibling")\n');
    const fragile = container.querySelector("test-fragile")!;
    await update('root = Stack([f, t])\nf = Fragile("boom")\nt = Text("sibling")\n');

    expect(fragile.isConnected).toBe(true);
    expect(fragile.textContent).toBe("fine");
    expect(container.querySelector("test-text")?.textContent).toBe("sibling");
    expect(lastErrors().map((e) => e.component)).toContain("Fragile");
  });

  it("recovers and clears the error when a good node arrives", async () => {
    await render('root = Stack([f])\nf = Fragile("fine")\n');
    await update('root = Stack([f])\nf = Fragile("boom")\n');
    expect(lastErrors().length).toBeGreaterThan(0);

    await update('root = Stack([f])\nf = Fragile("fixed")\n');
    expect(container.querySelector("test-fragile")?.textContent).toBe("fixed");
    expect(lastErrors()).toEqual([]);
  });

  it("draws nothing for an element whose constructor throws, and keeps its siblings", async () => {
    await render('root = Stack([b, t])\nb = Broken("x")\nt = Text("sibling")\n');
    expect(container.querySelector("test-broken")).toBeNull();
    expect(container.querySelector("test-text")?.textContent).toBe("sibling");
    expect(lastErrors().map((e) => e.component)).toContain("Broken");
  });

  it("catches a constructor's error as browsers raise it: createElement doesn't throw there", async () => {
    const createElement = document.createElement.bind(document);
    const spy = vi.spyOn(document, "createElement").mockImplementation((tag: string) => {
      try {
        return createElement(tag);
      } catch {
        return createElement("unknown");
      }
    });
    await render('root = Stack([b, t])\nb = Broken("x")\nt = Text("sibling")\n');
    spy.mockRestore();
    expect(container.querySelector("unknown")).toBeNull();
    expect(lastErrors().map((e) => e.component)).toContain("Broken");
  });

  it("draws on when a subscriber throws, reports it, and clears it with the element", async () => {
    await render('root = Stack([l, t])\nl = Listener("x")\nt = Text("old")\n', true);
    await update('root = Stack([l, t])\nl = Listener("x")\nt = Text("new")\n');
    expect(container.querySelector("test-text")?.textContent).toBe("new");
    expect(lastErrors().map((e) => e.message).join()).toContain("listener: boom");

    await update('root = Stack([t])\nt = Text("new")\n');
    expect(lastErrors()).toEqual([]);
  });

  it("reports an element that is defined late and throws on its props, and retries it", async () => {
    await render('root = Stack([f])\nf = FragileLate("boom")\n');
    expect(lastErrors()).toEqual([]);

    customElements.define("test-fragile-late", class extends TestFragile {});
    await expect.poll(() => lastErrors().map((e) => e.component)).toContain("FragileLate");

    await update('root = Stack([f])\nf = FragileLate("fixed")\n');
    expect(container.querySelector("test-fragile-late")?.textContent).toBe("fixed");
    expect(lastErrors()).toEqual([]);
  });

  it("clears the error when the failed element's position is gone", async () => {
    await render('root = Stack([b, t])\nb = Broken("x")\nt = Text("sibling")\n');
    expect(lastErrors().length).toBeGreaterThan(0);
    await update('root = Stack([t])\nt = Text("sibling")\n');
    expect(lastErrors()).toEqual([]);
  });

  it("reports nothing while streaming, and reports once the stream ends", async () => {
    const program = 'root = Stack([f])\nf = Fragile("boom")\n';
    await render(program, true);
    expect(errors.flat()).toEqual([]);
    await update(program, false);
    expect(lastErrors().map((e) => e.component)).toContain("Fragile");
  });

  it("reports and clears an error an element reports itself", async () => {
    await render('root = Stack([t])\nt = Text("x")\n');
    const text = container.querySelector("test-text")!;
    renderer!.handle.reportError(text, new Error("async failure"));
    await Promise.resolve();
    expect(lastErrors().map((e) => e.component)).toContain("Text");

    renderer!.handle.reportError(text, null);
    await Promise.resolve();
    expect(lastErrors()).toEqual([]);
  });
});
