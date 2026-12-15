import type { z } from "zod/v4";
import type { InputSchema } from "../definitions.js";
import { ControlFieldElement } from "./field.js";

const DEFAULT_TYPE = "text";

/** A single-line text field: its value is stored as the user types, and checked on blur. */
export class UiInput extends ControlFieldElement<z.infer<typeof InputSchema>, HTMLInputElement> {
  protected readonly componentType = "input";

  constructor() {
    super('<input class="form-field__control" id="control">');
    this.control.addEventListener("input", () => this.setValue(this.control.value));
    this.control.addEventListener("blur", () => this.validateOnLeave());
  }

  protected updateControl() {
    this.control.type = this.props.type ?? DEFAULT_TYPE;
    this.control.placeholder = this.props.placeholder ?? "";
  }
}
