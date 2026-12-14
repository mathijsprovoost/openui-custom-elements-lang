import type { z } from "zod/v4";
import type { CalloutSchema } from "../definitions.js";
import { ExampleElement } from "./base.js";
import { ICONS } from "./icons.js";
import { renderInlineMarkdown } from "./markdown.js";

type Variant = z.infer<typeof CalloutSchema>["variant"];

const DEFAULT_VARIANT: Variant = "info";

const VARIANT_ICONS: Record<Variant, string> = {
  error: ICONS.warningCircle,
  info: ICONS.info,
  success: ICONS.checkCircle,
  warning: ICONS.warning,
};

/** A highlighted message: an icon and a color per variant, a title, and inline markdown below it. */
export class UiCallout extends ExampleElement<z.infer<typeof CalloutSchema>> {
  #callout = this.query<HTMLElement>(".callout");
  #description = this.query<HTMLElement>(".callout__description");
  #icon = this.query<HTMLElement>(".callout__icon");
  #title = this.query<HTMLElement>(".callout__title");
  #variant: Variant | null = null;

  constructor() {
    super(`
      <div class="callout">
        <span class="callout__icon icon" aria-hidden="true"></span>
        <div class="callout__text">
          <h4 class="callout__title"></h4>
          <p class="callout__description" hidden></p>
        </div>
      </div>
    `);
  }

  protected update() {
    const variant = this.props.variant && this.props.variant in VARIANT_ICONS ? this.props.variant : DEFAULT_VARIANT;
    if (variant !== this.#variant) {
      this.#variant = variant;
      this.#callout.className = `callout callout--${variant}`;
      this.#icon.innerHTML = VARIANT_ICONS[variant];
    }
    this.#title.textContent = this.props.title ?? "";
    const { description } = this.props;
    this.#description.innerHTML = description ? renderInlineMarkdown(description) : "";
    this.#description.hidden = !description;
  }
}
