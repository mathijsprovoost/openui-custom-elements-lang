import { createFieldValidator, type FieldErrors, type FieldValidator } from "@openuidev/lang-core/runtime";
import type { OpenUIFormElement } from "openui-custom-elements-lang";
import type { z } from "zod/v4";
import type { FormSchema } from "../definitions.js";
import { ExampleElement } from "./base.js";

const ERROR_SUMMARY_INTRO = "There were errors!\nPlease correct the following fields:";

/** What the form needs from its fields, for the error summary. */
export interface FormField extends HTMLElement {
  readonly error: string | undefined;
  readonly fieldLabel: string;
  focusControl(): void;
}

/** Focus `control`, and bring all of `area` into view: the browser's own scroll can cut off a label. */
export const focusInView = (control: HTMLElement | undefined, area: HTMLElement, options?: FocusOptions) => {
  control?.focus({ ...options, preventScroll: true });
  area.scrollIntoView({ block: "nearest" });
};

const isBefore = (a: Node, b: Node) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;

/**
 * A form: its fields and buttons in two named slots. It names the form its fields' values belong to
 * (`formName`), and validates them with lang-core's field validator, as vue-lang's
 * `createFormValidation` does: fields register their rules, and a primary button validates them all.
 * An error summary above the fields then links to each one with an error.
 */
export class UiForm extends ExampleElement<z.infer<typeof FormSchema>> implements OpenUIFormElement {
  formName?: string;
  /** A select's new value is being drawn: a field it reveals takes the focus, and sets this back. */
  isChoosing = false;
  readonly validation: FieldValidator = createFieldValidator({
    get: () => this.#errors,
    update: (next) => this.#setErrors(typeof next === "function" ? next(this.#errors) : next),
  });
  #errors: FieldErrors = {};
  #errorListeners = new Set<() => void>();
  #errorSummary = this.query<HTMLElement>(".error-summary");
  #fields = new Set<FormField>();
  #form = this.query<HTMLFormElement>("form");

  constructor() {
    super(`
      <form class="form" novalidate>
        <div class="error-summary callout callout--error" tabindex="-1" aria-live="polite"></div>
        <div class="form__fields"><slot class="reveal-items" name="fields"></slot></div>
        <div class="form__buttons"><slot class="reveal-items" name="buttons"></slot></div>
      </form>
    `);
    this.#form.addEventListener("submit", (event) => event.preventDefault());
  }

  /** Call `listener` when a field's error changes. Returns the unsubscribe function. */
  onErrorsChange(listener: () => void): () => void {
    this.#errorListeners.add(listener);
    return () => {
      this.#errorListeners.delete(listener);
    };
  }

  /** Add a field the error summary can link to. Returns the function that removes it. */
  addField(field: FormField): () => void {
    this.#fields.add(field);
    return () => {
      this.#fields.delete(field);
    };
  }

  /**
   * Validate every field, and show the error summary or clear it. The summary stays as it is while
   * the user corrects the fields: clearing it when a field loses focus would move the page between
   * the press and the release of a click, and the click on the button would be lost.
   */
  validate(): boolean {
    const isValid = this.validation.validateForm();
    const invalidFields = [...this.#fields].filter((field) => field.error).sort((a, b) => (isBefore(a, b) ? -1 : 1));
    if (invalidFields.length > 0) this.#showErrorSummary(invalidFields);
    else this.#errorSummary.replaceChildren();
    return isValid;
  }

  /** Forget the fields' errors, and clear the error summary: for a button that resets the values. */
  clearErrors() {
    this.#setErrors({});
    this.#errorSummary.replaceChildren();
  }

  #setErrors(errors: FieldErrors) {
    if (errors === this.#errors) return;
    this.#errors = errors;
    for (const listener of [...this.#errorListeners]) listener();
  }

  #showErrorSummary(fields: FormField[]) {
    const content = document.createElement("div");
    content.className = "error-summary__content";
    const intro = document.createElement("p");
    intro.className = "error-summary__intro";
    intro.textContent = ERROR_SUMMARY_INTRO;
    const list = document.createElement("ul");
    list.className = "error-summary__list";
    for (const field of fields) {
      const link = document.createElement("a");
      link.className = "error-summary__link text-link text-hover-underline";
      // Only makes it a link: a fragment can't reach a control in another shadow root
      link.href = "#";
      link.textContent = field.fieldLabel;
      link.addEventListener("click", (event) => {
        event.preventDefault();
        field.focusControl();
      });
      const item = document.createElement("li");
      item.append(link);
      list.append(item);
    }
    content.append(intro, list);
    this.#errorSummary.replaceChildren(content);
    focusInView(this.#errorSummary, this.#errorSummary);
  }

  protected update() {
    this.formName = this.props.name;
    if (this.props.name) this.#form.setAttribute("aria-label", this.props.name);
    else this.#form.removeAttribute("aria-label");
  }
}

/** The parent element, or the host when `element` is the top of a shadow root. */
const parentOf = (element: Element): Element | null =>
  element.parentElement ?? (element.getRootNode() as Partial<ShadowRoot>).host ?? null;

/** The form `element` is drawn in, crossing shadow roots; null outside a form. */
export const formOf = (element: Element): UiForm | null => {
  for (let current = parentOf(element); current; current = parentOf(current)) {
    if (current instanceof UiForm) return current;
  }
  return null;
};
