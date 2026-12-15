import { ACTION_STEPS, type ActionPlan } from "@openuidev/lang-core";
import { formNameOf } from "openui-custom-elements-lang";
import type { z } from "zod/v4";
import type { ButtonSchema } from "../definitions.js";
import { ExampleElement } from "./base.js";
import { formOf } from "./form.js";

type Variant = NonNullable<z.infer<typeof ButtonSchema>["variant"]>;

const DEFAULT_VARIANT: Variant = "primary";
const STEP_CUSTOM_ACTION = "custom_action";
const VARIANTS: Variant[] = ["outline", "primary", "secondary"];

/** Whether an action sends or saves the form, so a primary button validates the form first. */
const needsValidation = (action: unknown): boolean => {
  const steps = (action as Partial<ActionPlan> | undefined)?.steps;
  if (!Array.isArray(steps)) return true;
  return steps.some(
    (step) =>
      step.type === ACTION_STEPS.ToAssistant ||
      (step.type as string) === STEP_CUSTOM_ACTION ||
      (step.type === ACTION_STEPS.Run && step.refType === "mutation"),
  );
};

/** Whether an action puts `$variables` back to their defaults. */
const isReset = (action: unknown): boolean => {
  const steps = (action as Partial<ActionPlan> | undefined)?.steps;
  return Array.isArray(steps) && steps.some((step) => step.type === ACTION_STEPS.Reset);
};

/** A button that runs its action: the label goes to the assistant when there is none. */
export class UiButton extends ExampleElement<z.infer<typeof ButtonSchema>> {
  #button = this.query<HTMLButtonElement>("button");

  constructor() {
    super('<button type="button"></button>');
    this.#button.addEventListener("click", () => void this.#run());
  }

  /** Whether a click validates the form around the button before it sends. */
  get isFormSubmit(): boolean {
    const { action, variant } = this.props;
    return formOf(this) !== null && (variant ?? DEFAULT_VARIANT) === "primary" && needsValidation(action);
  }

  async #run() {
    if (!this.openui || !this.isInteractive) return;
    const { action, label } = this.props;
    if (this.isFormSubmit && !formOf(this)?.validate()) return;
    await this.openui.triggerAction(label ?? "", formNameOf(this), action as ActionPlan | undefined);
    // They are about the values the fields had before
    if (isReset(action)) formOf(this)?.clearErrors();
  }

  protected update() {
    const variant = this.props.variant && VARIANTS.includes(this.props.variant) ? this.props.variant : DEFAULT_VARIANT;
    this.#button.className = `button button--${variant} focus-visible-donut`;
    this.#button.textContent = this.props.label ?? "";
    this.#button.disabled = !this.isInteractive;
  }
}
