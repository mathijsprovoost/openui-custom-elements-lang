import type { z } from "zod/v4";
import type { RowSchema } from "../definitions.js";
import { ExampleElement } from "./base.js";

/** Horizontal layout that wraps; it lays out its slotted children and has no props to draw. */
export class UiRow extends ExampleElement<z.infer<typeof RowSchema>> {
  constructor() {
    super('<div class="row"><slot class="reveal-items"></slot></div>');
  }

  protected update() {}
}
