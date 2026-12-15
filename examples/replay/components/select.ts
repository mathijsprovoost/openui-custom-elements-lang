import type { z } from "zod/v4";
import type { SelectSchema } from "../definitions.js";
import { ControlFieldElement } from "./field.js";

const DEFAULT_PLACEHOLDER = "Select";

/**
 * An option whose text sits in a `.text-ellipsis` span, so a long option is cut off in the
 * picker. Not `new Option()`, which happy-dom lacks, so the element also runs there.
 */
export const createOption = (text: string, value: string): HTMLOptionElement => {
  const option = document.createElement("option");
  const label = document.createElement("span");
  label.className = "text-ellipsis";
  label.textContent = text;
  option.append(label);
  option.value = value;
  return option;
};

/**
 * A native select, with its caret drawn by `.form-field__select`, and in browsers with
 * `appearance: base-select` a picker of its own, whose button shows the chosen option through
 * `<selectedcontent>`. The placeholder is the first option: picking it clears an optional field, and
 * it is disabled in a required one. Picking an option stores and checks it at once, as the Vue
 * example's select does. A field that the choice reveals takes the focus.
 */
export class UiSelect extends ControlFieldElement<z.infer<typeof SelectSchema>, HTMLSelectElement> {
  protected readonly componentType = "select";
  /** The options last drawn, joined, so a store change doesn't rebuild them. */
  #drawn: string | null = null;

  constructor() {
    // A browser without customizable selects drops the button when it parses the template
    super(`
      <div class="form-field__select">
        <select class="form-field__control" id="control">
          <button type="button"><selectedcontent class="text-ellipsis"></selectedcontent></button>
        </select>
      </div>
    `);
    this.control.addEventListener("change", () => {
      this.choose(this.control.value);
      this.validate();
    });
  }

  protected updateControl() {
    const placeholder = this.props.placeholder ?? DEFAULT_PLACEHOLDER;
    const options = (this.props.options ?? []).filter((option) => typeof option === "string");
    const key = JSON.stringify([placeholder, options, this.isRequired]);
    if (key === this.#drawn) return;
    this.#drawn = key;
    const placeholderOption = createOption(placeholder, "");
    placeholderOption.disabled = this.isRequired;
    // The base class sets the field's value right after this; keep the current one until then
    const { value } = this.control;
    // Options only: the picker's button stays
    for (const option of [...this.control.options]) option.remove();
    this.control.append(placeholderOption, ...options.map((option) => createOption(option, option)));
    this.control.value = value;
  }
}
