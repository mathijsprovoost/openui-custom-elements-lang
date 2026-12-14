import { createFieldValidator, type FieldErrors, type FieldValidator } from "@openuidev/lang-core/runtime";
import type { OpenUIFormElement } from "openui-custom-elements-lang";
import type { z } from "zod/v4";
import type { FormSchema } from "../definitions.js";
import { ExampleElement } from "./base.js";

/**
 * A form: its fields and buttons in two named slots. It names the form its fields' values belong to
 * (`formName`), and validates them with lang-core's field validator, as vue-lang's
 * `createFormValidation` does: fields register their rules, and a primary button validates them all.
 */
export class UiForm extends ExampleElement<z.infer<typeof FormSchema>> implements OpenUIFormElement {
  formName?: string;
  readonly validation: FieldValidator;
  #errorListeners = new Set<() => void>();
  #form = this.query<HTMLFormElement>("form");

  constructor() {
    super(`
      <form class="form" novalidate>
        <div class="form__fields"><slot name="fields"></slot></div>
        <div class="form__buttons"><slot name="buttons"></slot></div>
      </form>
    `);
    let errors: FieldErrors = {};
    this.validation = createFieldValidator({
      get: () => errors,
      update: (next) => {
        const updated = typeof next === "function" ? next(errors) : next;
        if (updated === errors) return;
        errors = updated;
        for (const listener of [...this.#errorListeners]) listener();
      },
    });
    this.#form.addEventListener("submit", (event) => event.preventDefault());
  }

  /** Call `listener` when a field's error changes. Returns the unsubscribe function. */
  onErrorsChange(listener: () => void): () => void {
    this.#errorListeners.add(listener);
    return () => {
      this.#errorListeners.delete(listener);
    };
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
