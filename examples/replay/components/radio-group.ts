import type { StateField } from "@openuidev/lang-core";
import type { z } from "zod/v4";
import type { RadioGroupSchema } from "../definitions.js";
import { ChoiceGroupElement, text, type ChoiceItem } from "./choice-group.js";

/**
 * Radio buttons for one value, as in react-ui: a string, which is `defaultValue` until the user
 * picks one, and is stored once streaming ends. Picking stores and checks it at once. The rules
 * check the same value, so a required group with a default passes untouched.
 */
export class UiRadioGroup extends ChoiceGroupElement<z.infer<typeof RadioGroupSchema>> {
  protected readonly componentType = "radio-group";
  protected readonly controlClass = "choice-field__control";
  protected readonly inputType = "radio";

  protected defaultValue(): unknown {
    return this.props.defaultValue;
  }

  protected fieldValue(field: StateField<unknown>): unknown {
    return field.value ?? this.props.defaultValue;
  }

  protected isChecked(item: ChoiceItem, field: StateField<unknown> | null): boolean {
    const value = field ? this.fieldValue(field) : this.props.defaultValue;
    return value === item.key;
  }

  protected onChange(input: HTMLInputElement) {
    if (!input.checked) return;
    this.setValue(input.value);
    this.validate();
  }

  protected toItem(props: Record<string, unknown>): ChoiceItem {
    return { description: text(props.description), key: text(props.value), label: text(props.label) };
  }
}
