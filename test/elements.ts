// Test custom elements and the library that draws with them.
import { z } from "zod/v4";
import { createLibrary, defineComponent, type OpenUIElement, type OpenUIHandle } from "../src/index.js";

/** How often each element received props, by element. */
export const propsAssignments = new WeakMap<HTMLElement, number>();

/** Base for the test elements: counts props assignments and calls `update`. */
class TestElement extends HTMLElement implements OpenUIElement {
  openui?: OpenUIHandle;
  statementId?: string;
  #props: Record<string, unknown> = {};

  get props() {
    return this.#props;
  }

  set props(value: Record<string, unknown>) {
    this.#props = value;
    propsAssignments.set(this, (propsAssignments.get(this) ?? 0) + 1);
    this.update();
  }

  update() {}
}

/** Renders its text as its own text content (it has no slotted children). */
class TestText extends TestElement {
  update() {
    this.textContent = String(this.props["text"] ?? "");
  }
}

/** Shadow root with a default slot. */
class TestStack extends TestElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" }).innerHTML = "<slot></slot>";
  }
}

/** Shadow root with a `header` slot and a default slot. */
class TestCard extends TestElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" }).innerHTML = '<header><slot name="header"></slot></header><slot></slot>';
  }
}

/** Shadow root with a default slot; its tag is defined only by the test that needs it. */
export class TestLate extends TestElement {}

customElements.define("test-text", TestText);
customElements.define("test-stack", TestStack);
customElements.define("test-card", TestCard);

export const Text = defineComponent({
  name: "Text",
  props: z.object({ text: z.string() }),
  description: "Text",
  component: "test-text",
});

export const Late = defineComponent({
  name: "Late",
  props: z.object({ label: z.string() }),
  description: "Defined late",
  component: "test-late",
});

export const Card = defineComponent({
  name: "Card",
  props: z.object({
    header: z.union([z.string(), Text.ref]).optional(),
    children: z.array(z.any()),
    variant: z.string().optional(),
  }),
  description: "Card",
  component: "test-card",
});

export const Stack = defineComponent({
  name: "Stack",
  props: z.object({ children: z.array(z.any()) }),
  description: "Stack",
  component: "test-stack",
});

export const library = createLibrary({ components: [Stack, Card, Text, Late], root: "Stack" });
