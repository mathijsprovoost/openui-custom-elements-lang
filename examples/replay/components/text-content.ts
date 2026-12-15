import type { z } from "zod/v4";
import type { TextContentSchema } from "../definitions.js";
import { ExampleElement } from "./base.js";
import { renderMarkdown } from "./markdown.js";
import { watchScrolling } from "./scrolling.js";

const NAME_CODE_BLOCK = "Code";

/** A block of markdown, drawn with the foundation's rich-text styles. */
export class UiTextContent extends ExampleElement<z.infer<typeof TextContentSchema>> {
  #body = this.query<HTMLElement>(".rich-text");
  #codeBlocks: ReturnType<typeof watchScrolling>[] = [];
  #text: string | null = null;

  constructor() {
    super('<div class="rich-text"></div>');
  }

  connectedCallback() {
    super.connectedCallback();
    this.#watchCodeBlocks();
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    this.#stopWatching();
  }

  protected update() {
    const text = this.props.text ?? "";
    // update also runs on store changes: parse again only when the text changed
    if (text === this.#text) return;
    this.#text = text;
    this.#body.innerHTML = renderMarkdown(text);
    if (this.isConnected) this.#watchCodeBlocks();
  }

  /** A code block doesn't wrap, so a long line makes it scroll: the keyboard has to reach it then. */
  #watchCodeBlocks() {
    this.#stopWatching();
    this.#codeBlocks = [...this.#body.querySelectorAll("pre")].map((block) =>
      watchScrolling(block, [], () => NAME_CODE_BLOCK),
    );
  }

  #stopWatching() {
    for (const block of this.#codeBlocks) block.stop();
    this.#codeBlocks = [];
  }
}
