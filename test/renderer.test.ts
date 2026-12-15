import { afterEach, describe, expect, it, vi } from "vitest";
import { createLibrary, createRenderer, type Renderer } from "../src/index.js";
import { Card, Late, library, propsAssignments, Stack, TestLate, Text } from "./elements.js";

const PROGRAM = [
  "root = Stack([card, note])",
  'card = Card(title, [body, "plain text"])',
  'title = Text("Title")',
  'body = Text("Body text that streams")',
  'note = Text("Note")',
  "",
].join("\n");

let renderer: Renderer | null = null;
let container: HTMLElement;

const render = async (response: string, isStreaming = false) => {
  container = document.createElement("div");
  document.body.append(container);
  renderer = createRenderer(container, { library, response, isStreaming });
  await renderer.settled();
  return renderer;
};

const update = async (response: string, isStreaming: boolean) => {
  renderer!.update({ response, isStreaming });
  await renderer!.settled();
};

const byStatement = (id: string) => container.querySelector(`[data-test-id="${id}"]`);

// Elements carry their statementId as a property only; tag them so the tests can find them
const tagStatements = () => {
  for (const element of container.querySelectorAll("*")) {
    const id = (element as { statementId?: string }).statementId;
    if (id) element.setAttribute("data-test-id", id);
  }
};

afterEach(() => {
  renderer?.destroy();
  renderer = null;
  container?.remove();
});

describe("drawing the tree", () => {
  it("draws each node as its custom element, with props and statementId", async () => {
    await render(PROGRAM);
    tagStatements();
    const root = container.firstElementChild!;
    expect(root.localName).toBe("test-stack");
    expect((root as { statementId?: string }).statementId).toBe("root");
    expect(byStatement("note")?.textContent).toBe("Note");
    expect((byStatement("body") as { props?: unknown }).props).toEqual({ text: "Body text that streams" });
  });

  it("renders element props into slots: children into the default slot, others by prop name", async () => {
    await render(PROGRAM);
    tagStatements();
    const card = byStatement("card")!;
    const title = byStatement("title")!;
    expect(title.parentElement).toBe(card);
    expect(title.getAttribute("slot")).toBe("header");
    expect(byStatement("body")!.hasAttribute("slot")).toBe(false);
  });

  it("renders strings among slotted elements as text: a text node in the default slot", async () => {
    await render(PROGRAM);
    tagStatements();
    const card = byStatement("card")!;
    const texts = [...card.childNodes].filter((node) => node.nodeType === Node.TEXT_NODE);
    expect(texts.map((node) => node.textContent)).toEqual(["plain text"]);
  });

  it("slots a plain string in a slot prop, in a span with that slot", async () => {
    await render('root = Stack([card])\ncard = Card("A plain header", [])\n');
    const span = container.querySelector("test-card > span")!;
    expect(span.getAttribute("slot")).toBe("header");
    expect(span.textContent).toBe("A plain header");
  });

  it("leaves props whose schema holds no component out of the slots", async () => {
    await render('root = Stack([card])\ncard = Card("Header", [], "primary")\n');
    const card = container.querySelector("test-card") as HTMLElement & { props?: Record<string, unknown> };
    expect(card.textContent).toBe("Header");
    expect(card.props?.["variant"]).toBe("primary");
  });

  it("assigns slotted children to the shadow root's slots", async () => {
    await render(PROGRAM);
    tagStatements();
    const card = byStatement("card")!;
    const header = card.shadowRoot!.querySelector<HTMLSlotElement>('slot[name="header"]')!;
    expect(header.assignedElements()).toEqual([byStatement("title")]);
  });

  it("keeps children the renderer did not create, and leaves them in place", async () => {
    container = document.createElement("div");
    const own = document.createElement("p");
    container.append(own);
    document.body.append(container);
    renderer = createRenderer(container, { library, response: PROGRAM });
    await renderer.settled();
    expect(container.firstChild).toBe(own);
    expect(container.children[1]?.localName).toBe("test-stack");
  });
});

describe("streaming", () => {
  it("keeps every element's identity from its first chunk to the end of the stream", async () => {
    const start = PROGRAM.indexOf("note =");
    await render(PROGRAM.slice(0, start), true);
    tagStatements();
    const before = ["root", "card", "title", "body"].map(byStatement);
    expect(before.every(Boolean)).toBe(true);

    for (let end = start + 1; end <= PROGRAM.length; end++) await update(PROGRAM.slice(0, end), true);
    await update(PROGRAM, false);
    tagStatements();

    expect(["root", "card", "title", "body"].map(byStatement)).toEqual(before);
    expect(byStatement("note")?.textContent).toBe("Note");
  });

  it("updates only the element whose text grew, and none of its unchanged siblings", async () => {
    const program = 'root = Stack([a, b])\na = Text("fixed")\nb = Text("growing text")\n';
    const start = program.indexOf('b = Text("') + 'b = Text("g'.length;
    await render(program.slice(0, start), true);
    const [a, b] = [...container.querySelectorAll<HTMLElement>("test-text")];
    const before = { a: propsAssignments.get(a!), b: propsAssignments.get(b!) };

    for (let end = start + 1; end < program.length - 2; end++) await update(program.slice(0, end), true);

    expect(b!.textContent).toBe("growing text");
    expect(propsAssignments.get(a!)).toBe(before.a);
    expect(propsAssignments.get(b!)).toBeGreaterThan(before.b!);
  });

  it("renders every chunk of a stream without throwing", async () => {
    await render("", true);
    for (let end = 1; end <= PROGRAM.length; end++) await update(PROGRAM.slice(0, end), true);
    await update(PROGRAM, false);
    expect(container.querySelectorAll("test-text")).toHaveLength(3);
  });

  it("slots text in a slot prop before any element arrives, and keeps that text node", async () => {
    const program = 'root = Stack(["Intro", x])\nx = Text("after")\n';
    await render(program.slice(0, program.indexOf(", x")), true);
    const stack = container.querySelector("test-stack")!;
    const intro = stack.firstChild;
    expect(intro?.nodeType).toBe(Node.TEXT_NODE);
    expect(intro?.textContent).toBe("Intro");

    for (let end = program.indexOf(", x") + 1; end <= program.length; end++) await update(program.slice(0, end), true);
    await update(program, false);

    expect(stack.firstChild).toBe(intro);
    expect(stack.querySelector("test-text")?.textContent).toBe("after");
  });

  it("replaces an element when a node of another type takes its position", async () => {
    await render('root = Stack([x])\nx = Text("first")\n');
    const text = container.querySelector("test-text");
    await update('root = Stack([x])\nx = Card("header", [])\n', false);
    expect(text!.isConnected).toBe(false);
    expect(container.querySelector("test-stack > test-card")).not.toBeNull();
  });

  it("removes the elements of positions that are gone", async () => {
    await render('root = Stack([a, b])\na = Text("a")\nb = Text("b")\n');
    await update('root = Stack([a])\na = Text("a")\n', false);
    expect([...container.querySelectorAll("test-text")].map((t) => t.textContent)).toEqual(["a"]);
  });
});

describe("the handle", () => {
  it("is every element's openui property, and reads the latest render", async () => {
    await render(PROGRAM, true);
    const text = container.querySelector("test-text") as { openui?: { isStreaming: boolean } };
    expect(text.openui).toBe(renderer!.handle);
    expect(text.openui!.isStreaming).toBe(true);
    await update(PROGRAM, false);
    expect(text.openui!.isStreaming).toBe(false);
  });

  it("notifies subscribers when streaming ends, not on chunks that only change text", async () => {
    const start = PROGRAM.length - 10;
    await render(PROGRAM.slice(0, start), true);
    let calls = 0;
    renderer!.handle.subscribe(() => calls++);
    for (let end = start + 1; end <= PROGRAM.length; end++) await update(PROGRAM.slice(0, end), true);
    expect(calls).toBe(0);
    await update(PROGRAM, false);
    expect(calls).toBe(1);
  });
});

describe("lifecycle", () => {
  it("shares a container with another renderer without moving its elements", async () => {
    await render(PROGRAM);
    const other = createRenderer(container, { library, response: PROGRAM });
    await other.settled();
    const before = [...container.childNodes];
    const insertBefore = vi.spyOn(container, "insertBefore");

    await update(PROGRAM.replace("Note", "Changed"), false);
    other.update({ response: PROGRAM.replace("Note", "Changed too") });
    await other.settled();
    expect(insertBefore).not.toHaveBeenCalled();
    expect([...container.childNodes]).toEqual(before);

    other.destroy();
    expect([...container.childNodes]).toEqual(before.slice(0, 1));
  });

  it("re-applies its properties to an element whose tag is defined after it was drawn", async () => {
    await render('root = Stack([x])\nx = Late("later")\n');
    const late = container.querySelector("test-late") as HTMLElement & { props?: unknown };
    expect(Object.hasOwn(late, "props")).toBe(true);

    let received: unknown = null;
    class Defined extends TestLate {
      update() {
        received = this.props;
      }
    }
    customElements.define("test-late", Defined);
    await customElements.whenDefined("test-late");
    await Promise.resolve();

    expect(late).toBeInstanceOf(Defined);
    expect(Object.hasOwn(late, "props")).toBe(false);
    expect(received).toEqual({ label: "later" });
  });

  it("draws afresh with a new library", async () => {
    await render(PROGRAM);
    const before = container.querySelector("test-stack");
    const other = createLibrary({ components: [Stack, Card, Text, Late], root: "Stack" });
    renderer!.update({ library: other });
    await renderer!.settled();
    const after = container.querySelector("test-stack");
    expect(after).not.toBeNull();
    expect(after).not.toBe(before);
    expect(container.querySelectorAll("test-stack")).toHaveLength(1);
  });

  it("removes what it drew on destroy, and ignores later updates", async () => {
    await render(PROGRAM);
    renderer!.destroy();
    expect(container.childNodes).toHaveLength(0);
    renderer!.update({ response: PROGRAM });
    await renderer!.settled();
    expect(container.childNodes).toHaveLength(0);
  });
});
