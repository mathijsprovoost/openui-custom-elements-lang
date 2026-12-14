import type { z } from "zod/v4";
import type { TextareaSchema } from "../definitions.js";
import { FieldElement } from "./field.js";

/** A multi-line text field: its value is stored as the user types, and checked on blur. */
export class UiTextarea extends FieldElement<z.infer<typeof TextareaSchema>, HTMLTextAreaElement> {
  protected readonly componentType = "textarea";

  constructor() {
    super('<textarea class="field__control field__control--textarea" id="control" rows="4"></textarea>');
    this.control.addEventListener("input", () => this.setValue(this.control.value));
    this.control.addEventListener("blur", () => this.validate());
  }

  protected updateControl() {
    this.control.placeholder = this.props.placeholder ?? "";
  }
}
