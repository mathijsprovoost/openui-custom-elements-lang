import { parseStructuredRules, type ParsedRule, type StateField } from "@openuidev/lang-core";
import { formNameOf, stateField } from "openui-custom-elements-lang";
import { ExampleElement } from "./base.js";
import { focusInView, formOf, type FormField, type UiForm } from "./form.js";

const ATTRIBUTE_ARIA_DESCRIBEDBY = "aria-describedby";
const ATTRIBUTE_ARIA_INVALID = "aria-invalid";
export const ERROR_ID = "error";
const MARKER_OPTIONAL = "(optional)";
const MARKER_REQUIRED = "(required)";
const RULE_REQUIRED = "required";

/** The text and marker of an `.input-label`, which is a `<label>` or a `<legend>`. */
export const LABEL_MARKUP = '<span class="input-label__text"></span><span class="input-label__marker"></span>';

/** Always present and empty without an error, so `aria-describedby` can point at it for good. */
export const ERROR_MARKUP = `<p class="error-message" id="${ERROR_ID}"></p>`;

const noop = () => {};

/** What the pointer is pressing, from its press to its release. */
let pressed: Element | null = null;
document.addEventListener("pointerdown", ({ target }) => (pressed = target as Element), { capture: true });
for (const type of ["pointercancel", "pointerup"]) {
  document.addEventListener(type, () => (pressed = null), { capture: true });
}

/** What every field shares. `value` is a `$binding` or a plain value. */
interface FieldProps {
  label: string;
  name: string;
  rules?: unknown;
  value?: unknown;
}

/**
 * Base for the form fields: a label with its "(required)" or "(optional)" marker (on a field that
 * can have rules), the controls, and the error. The value lives in the form state (or in the
 * `$binding` passed as `value`), so actions send it with the form. While a field is interactive
 * and has rules, it registers them with its form's validator, as vue-lang's fields do. The
 * template holds `LABEL_MARKUP` in an `.input-label` and `ERROR_MARKUP`.
 */
export abstract class FieldElement<Props extends FieldProps> extends ExampleElement<Props> implements FormField {
  #errorMessage = this.query<HTMLElement>(".error-message");
  #form: UiForm | null = null;
  #label = this.query<HTMLElement>(".input-label__text");
  #marker = this.query<HTMLElement>(".input-label__marker");
  /** The name the field's rules are registered under, or null. */
  #registered: string | null = null;
  #leaveForm = noop;
  #stopErrors = noop;

  /** Stored with a form field's value, so the app can tell fields apart. */
  protected abstract readonly componentType: string;
  /** False for a field that takes no rules, which can't be required, so a marker would say nothing. */
  protected readonly hasMarker: boolean = true;

  connectedCallback() {
    this.#form = formOf(this);
    this.#leaveForm = this.#form?.addField(this) ?? noop;
    this.#stopErrors = this.#form?.onErrorsChange(() => this.update()) ?? noop;
    super.connectedCallback();
    if (!this.#form?.isChoosing) return;
    this.#form.isChoosing = false;
    // Later, because a customizable select takes the focus back while its picker closes
    setTimeout(() => this.focusControl());
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    this.#leaveForm();
    this.#leaveForm = noop;
    this.#stopErrors();
    this.#stopErrors = noop;
    // A field that was hidden by another one's value comes back without its old error
    if (this.#registered) this.#form?.validation.clearFieldError(this.#registered);
    this.#register(null);
    this.#form = null;
  }

  /** The message of the rule the field broke when it was last checked. */
  get error(): string | undefined {
    const field = this.field();
    return field ? this.#form?.validation.getFieldError(field.name) : undefined;
  }

  get fieldLabel(): string {
    return this.props.label || (this.props.name ?? "");
  }

  /**
   * Move the focus to the field: in a group, to the checked option, or the first without one. The
   * ring shows after a mouse click too, which a select, radio or checkbox wouldn't get by itself.
   */
  focusControl() {
    const controls = this.controls();
    focusInView(controls.find((control) => control instanceof HTMLInputElement && control.checked) ?? controls[0], this, {
      focusVisible: true,
    });
  }

  protected get rules(): ParsedRule[] {
    return parseStructuredRules(this.props.rules);
  }

  protected get isRequired(): boolean {
    return this.rules.some((rule) => rule.type === RULE_REQUIRED);
  }

  /** The controls that take `aria-invalid` when the field has an error. */
  protected abstract controls(): HTMLElement[];

  /** The field's state, once it is connected and named; resolve it again for every read and write. */
  protected field(): StateField<unknown> | null {
    const { name } = this.props;
    if (!name || !this.isConnected || !this.openui) return null;
    return stateField(this, name, this.props.value, this.componentType);
  }

  /**
   * The value the field shows before the user sets one, stored in the form state once streaming
   * ends (vue-lang's `useSetDefaultValue`), so an untouched field sends what it shows. Undefined
   * for none.
   */
  protected defaultValue(): unknown {
    return undefined;
  }

  /** The value the rules check: the stored one, unless the field fills in its defaults. */
  protected fieldValue(field: StateField<unknown>): unknown {
    return field.value;
  }

  /** Store what the user entered and clear the field's error until it is validated again. */
  protected setValue(value: unknown) {
    const field = this.field();
    if (!field) return;
    field.setValue(value);
    this.#form?.validation.clearFieldError(field.name);
  }

  /** As `setValue`, for a choice that can reveal another field, which then takes the focus. */
  protected choose(value: unknown) {
    const form = this.#form;
    if (form) {
      form.isChoosing = true;
      // After the render, which is a microtask
      setTimeout(() => {
        form.isChoosing = false;
      });
    }
    this.setValue(value);
  }

  protected validate() {
    const field = this.field();
    if (field) this.#form?.validation.validateField(field.name, this.fieldValue(field), this.rules);
  }

  /**
   * Check the field once the user leaves it. An error makes the form taller, so one that shows on
   * the press of a click would move the button away before the release, and the click would be lost:
   * wait for the release. The form's own buttons check every field, or reset them, so none then.
   */
  protected validateOnLeave() {
    if (!pressed) {
      this.validate();
      return;
    }
    if (pressed.closest("ui-button") && this.#form?.contains(pressed)) return;
    const released = new AbortController();
    for (const type of ["pointercancel", "pointerup"]) {
      document.addEventListener(
        type,
        () => {
          released.abort();
          // After the click, which follows the release
          setTimeout(() => this.validate());
        },
        { signal: released.signal },
      );
    }
  }

  /** Draw the controls: their name, value, and whether they can be used. */
  protected abstract updateControls(field: StateField<unknown> | null): void;

  protected update() {
    this.#label.textContent = this.props.label ?? "";
    // No marker while the rules may still stream in, so it doesn't change from optional to required
    const isRuleKnown = this.props.rules !== undefined || this.isInteractive;
    const marker = this.isRequired ? MARKER_REQUIRED : MARKER_OPTIONAL;
    this.#marker.textContent = this.hasMarker && isRuleKnown ? marker : "";
    const field = this.field();
    this.updateControls(field);
    this.#applyDefault(field);
    this.#register(field);
    const { error } = this;
    this.#errorMessage.textContent = error ?? "";
    for (const control of this.controls()) {
      if (error) control.setAttribute(ATTRIBUTE_ARIA_INVALID, "true");
      else control.removeAttribute(ATTRIBUTE_ARIA_INVALID);
    }
  }

  /**
   * Ask the runtime to store the default; it writes only once streaming has ended and while the
   * field has no value, so the store change this causes makes the next call do nothing. Not for a
   * `$binding`: the runtime would write the form state, and the binding's variable gets its
   * default where it is declared.
   */
  #applyDefault(field: StateField<unknown> | null) {
    if (!field || field.isReactive || !this.openui) return;
    this.openui.applyDefault({
      componentType: this.componentType,
      defaultValue: this.defaultValue(),
      existingValue: field.value,
      formName: formNameOf(this),
      name: field.name,
    });
  }

  /** Register the rules once the field has streamed in, under its current name. */
  #register(field: StateField<unknown> | null) {
    const validation = this.#form?.validation;
    const { rules } = this;
    const name = field && validation && this.isInteractive && rules.length > 0 ? field.name : null;
    if (this.#registered && this.#registered !== name) validation?.unregisterField(this.#registered);
    this.#registered = name;
    if (name) {
      validation?.registerField(name, rules, () => {
        const current = this.field();
        return current ? this.fieldValue(current) : undefined;
      });
    }
  }
}

type Control = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;

/** Base of Input, Select and Textarea: one control in a `.form-field`, its value a string. */
export abstract class ControlFieldElement<Props extends FieldProps, C extends Control> extends FieldElement<Props> {
  protected readonly control: C;

  /** `controlMarkup` is the control, with `id="control"` and the class `form-field__control`. */
  constructor(controlMarkup: string) {
    super(`
      <div class="form-field">
        <label class="input-label" for="control">${LABEL_MARKUP}</label>
        ${controlMarkup}
        <div class="form-field__messages">${ERROR_MARKUP}</div>
      </div>
    `);
    this.control = this.query<C>("#control");
    this.control.setAttribute(ATTRIBUTE_ARIA_DESCRIBEDBY, ERROR_ID);
  }

  protected controls(): HTMLElement[] {
    return [this.control];
  }

  /** Draw what the field adds to the shared parts: placeholder, type, options. */
  protected abstract updateControl(): void;

  protected updateControls(field: StateField<unknown> | null) {
    this.control.name = this.props.name ?? "";
    this.control.disabled = !this.isInteractive;
    this.updateControl();
    if (!field) return;
    const value = String(field.value ?? "");
    // Assigning the same value would move the caret to the end while the user types
    if (this.control.value !== value) this.control.value = value;
  }
}
