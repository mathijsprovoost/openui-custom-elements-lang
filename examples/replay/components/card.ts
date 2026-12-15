import type { z } from "zod/v4";
import type { CardSchema } from "../definitions.js";
import { ExampleElement, setOptionalText } from "./base.js";

/** A titled group: the card background, a header, and the children in the default slot. */
export class UiCard extends ExampleElement<z.infer<typeof CardSchema>> {
  #description = this.query<HTMLElement>(".card__description");
  #title = this.query<HTMLElement>(".card__title");

  constructor() {
    super(`
      <div class="card">
        <div class="card-background"></div>
        <div class="card__header">
          <h3 class="card__title"></h3>
          <p class="card__description" hidden></p>
        </div>
        <div class="card__content"><slot class="reveal-items"></slot></div>
      </div>
    `);
  }

  protected update() {
    this.#title.textContent = this.props.title ?? "";
    setOptionalText(this.#description, this.props.description);
  }
}
