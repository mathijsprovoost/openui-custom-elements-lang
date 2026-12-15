import type { z } from "zod/v4";
import type { TextareaSchema } from "../definitions.js";
import { ControlFieldElement } from "./field.js";

/** A multi-line text field: its value is stored as the user types, and checked on blur. */
export class UiTextarea extends ControlFieldElement<z.infer<typeof TextareaSchema>, HTMLTextAreaElement> {
  protected readonly componentType = "textarea";

  constructor() {
    super('<textarea class="form-field__control" id="control"></textarea>');
    this.control.addEventListener("input", () => this.setValue(this.control.value));
    this.control.addEventListener("blur", () => this.validateOnLeave());
  }

  protected updateControl() {
    this.control.placeholder = this.props.placeholder ?? "";
  }
}
