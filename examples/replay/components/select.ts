import type { z } from "zod/v4";
import type { SelectSchema } from "../definitions.js";
import { FieldElement } from "./field.js";
import { ICONS } from "./icons.js";

const DEFAULT_PLACEHOLDER = "Select";

/** Not `new Option()`, which happy-dom lacks, so the element also runs there. */
const createOption = (text: string, value: string): HTMLOptionElement => {
  const option = document.createElement("option");
  option.textContent = text;
  option.value = value;
  return option;
};

/**
 * A native select with a caret icon: the placeholder is a first option that can't be picked again.
 * Picking an option stores and checks it at once, as the Vue example's select does.
 */
export class UiSelect extends FieldElement<z.infer<typeof SelectSchema>, HTMLSelectElement> {
  protected readonly componentType = "select";
  /** The options last drawn, joined, so a store change doesn't rebuild them. */
  #drawn: string | null = null;

  constructor() {
    super(`
      <div class="field__select">
        <select class="field__control" id="control"></select>
        <span class="field__caret icon" aria-hidden="true">${ICONS.caretDown}</span>
      </div>
    `);
    this.control.addEventListener("change", () => {
      this.setValue(this.control.value);
      this.validate();
    });
  }

  protected updateControl() {
    const placeholder = this.props.placeholder ?? DEFAULT_PLACEHOLDER;
    const options = (this.props.options ?? []).filter((option) => typeof option === "string");
    const key = JSON.stringify([placeholder, options]);
    if (key === this.#drawn) return;
    this.#drawn = key;
    const placeholderOption = createOption(placeholder, "");
    placeholderOption.disabled = true;
    // The base class sets the field's value right after this; keep the current one until then
    const { value } = this.control;
    this.control.replaceChildren(placeholderOption, ...options.map((option) => createOption(option, option)));
    this.control.value = value;
  }
}
