import type { z } from "zod/v4";
import type { StackSchema } from "../definitions.js";
import { ExampleElement } from "./base.js";

const DEFAULT_GAP = "md";

/** Vertical layout; the gap is a modifier class per size. */
export class UiStack extends ExampleElement<z.infer<typeof StackSchema>> {
  #stack = this.query<HTMLElement>(".stack");

  constructor() {
    super('<div class="stack"><slot class="reveal-items"></slot></div>');
  }

  protected update() {
    this.#stack.className = `stack stack--gap-${this.props.gap ?? DEFAULT_GAP}`;
  }
}
