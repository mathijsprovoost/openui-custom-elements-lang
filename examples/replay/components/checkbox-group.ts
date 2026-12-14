import type { z } from "zod/v4";
import type { CheckBoxGroupSchema } from "../definitions.js";
import { AggregateGroupElement } from "./choice-group.js";

/** Checkboxes for any number of options. `{required: true}` asks for at least one. */
export class UiCheckBoxGroup extends AggregateGroupElement<z.infer<typeof CheckBoxGroupSchema>> {
  protected readonly componentType = "checkbox-group";
  protected readonly controlClass = "choice-field__control";
}
