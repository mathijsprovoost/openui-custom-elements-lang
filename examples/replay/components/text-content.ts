import type { z } from "zod/v4";
import type { TextContentSchema } from "../definitions.js";
import { ExampleElement } from "./base.js";
import { renderMarkdown } from "./markdown.js";

/** A block of markdown, drawn with the foundation's rich-text styles. */
export class UiTextContent extends ExampleElement<z.infer<typeof TextContentSchema>> {
  #body = this.query<HTMLElement>(".rich-text");
  #text: string | null = null;

  constructor() {
    super('<div class="rich-text"></div>');
  }

  protected update() {
    const text = this.props.text ?? "";
    // update also runs on store changes: parse again only when the text changed
    if (text === this.#text) return;
    this.#text = text;
    this.#body.innerHTML = renderMarkdown(text);
  }
}
