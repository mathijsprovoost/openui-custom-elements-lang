import { parseStructuredRules, type ParsedRule, type StateField } from "@openuidev/lang-core";
import { stateField } from "openui-custom-elements-lang";
import { ExampleElement, setOptionalText } from "./base.js";
import { formOf, type UiForm } from "./form.js";

const ATTRIBUTE_ARIA_DESCRIBEDBY = "aria-describedby";
const ATTRIBUTE_ARIA_INVALID = "aria-invalid";
const ERROR_ID = "error";

const noop = () => {};

/** What Input, Select and Textarea share. `value` is a `$binding` or a plain value. */
interface FieldProps {
  label: string;
  name: string;
  placeholder?: string;
  rules?: unknown;
  value?: unknown;
}

type Control = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;

/**
 * Base for the form fields: a label, the control, and its error. The value lives in the form state
 * (or in the `$binding` passed as `value`), so actions send it with the form. While a field is
 * interactive and has rules, it registers them with its form's validator, as vue-lang's fields do.
 */
export abstract class FieldElement<Props extends FieldProps, C extends Control> extends ExampleElement<Props> {
  protected readonly control: C;
  #error = this.query<HTMLElement>(".field__error");
  #form: UiForm | null = null;
  #label = this.query<HTMLElement>(".field__label");
  /** The name the field's rules are registered under, or null. */
  #registered: string | null = null;
  #stopErrors = noop;

  /** Stored with a form field's value, so the app can tell fields apart. */
  protected abstract readonly componentType: string;

  /** `controlMarkup` is the control, with `id="control"` and the class `field__control`. */
  constructor(controlMarkup: string) {
    super(`
      <div class="field">
        <label class="field__label" for="control"></label>
        ${controlMarkup}
        <p class="field__error" id="${ERROR_ID}" hidden></p>
      </div>
    `);
    this.control = this.query<C>("#control");
  }

  connectedCallback() {
    this.#form = formOf(this);
    this.#stopErrors = this.#form?.onErrorsChange(() => this.update()) ?? noop;
    super.connectedCallback();
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    this.#stopErrors();
    this.#stopErrors = noop;
    this.#register(null);
    this.#form = null;
  }

  protected get rules(): ParsedRule[] {
    return parseStructuredRules(this.props.rules);
  }

  /** The field's state, once it is connected and named; resolve it again for every read and write. */
  protected field(): StateField<unknown> | null {
    const { name } = this.props;
    if (!name || !this.isConnected || !this.openui) return null;
    return stateField(this, name, this.props.value, this.componentType);
  }

  /** Store what the user entered and clear the field's error until it is validated again. */
  protected setValue(value: string) {
    const field = this.field();
    if (!field) return;
    field.setValue(value);
    this.#form?.validation.clearFieldError(field.name);
  }

  protected validate() {
    const field = this.field();
    if (field) this.#form?.validation.validateField(field.name, field.value, this.rules);
  }

  /** Draw what the field adds to the shared parts: placeholder, type, options. */
  protected abstract updateControl(): void;

  protected update() {
    this.#label.textContent = this.props.label ?? "";
    this.control.name = this.props.name ?? "";
    this.control.disabled = !this.isInteractive;
    this.updateControl();
    const field = this.field();
    if (field) {
      const value = String(field.value ?? "");
      // Assigning the same value would move the caret to the end while the user types
      if (this.control.value !== value) this.control.value = value;
    }
    this.#register(field);
    const error = field ? this.#form?.validation.getFieldError(field.name) : undefined;
    setOptionalText(this.#error, error);
    if (error) {
      this.control.setAttribute(ATTRIBUTE_ARIA_INVALID, "true");
      this.control.setAttribute(ATTRIBUTE_ARIA_DESCRIBEDBY, ERROR_ID);
    } else {
      this.control.removeAttribute(ATTRIBUTE_ARIA_INVALID);
      this.control.removeAttribute(ATTRIBUTE_ARIA_DESCRIBEDBY);
    }
  }

  /** Register the rules once the field has streamed in, under its current name. */
  #register(field: StateField<unknown> | null) {
    const validation = this.#form?.validation;
    const rules = this.rules;
    const name = field && validation && this.isInteractive && rules.length > 0 ? field.name : null;
    if (this.#registered && this.#registered !== name) validation?.unregisterField(this.#registered);
    this.#registered = name;
    if (name) validation?.registerField(name, rules, () => this.field()?.value);
  }
}
