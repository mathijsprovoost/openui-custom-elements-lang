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

/** A button that runs its action: the label goes to the assistant when there is none. */
export class UiButton extends ExampleElement<z.infer<typeof ButtonSchema>> {
  #button = this.query<HTMLButtonElement>("button");

  constructor() {
    super('<button class="button" type="button"></button>');
    this.#button.addEventListener("click", () => this.#run());
  }

  #run() {
    if (!this.openui || !this.isInteractive) return;
    const { action, label, variant } = this.props;
    const validation = formOf(this)?.validation;
    if (validation && (variant ?? DEFAULT_VARIANT) === "primary" && needsValidation(action)) {
      if (!validation.validateForm()) return;
    }
    void this.openui.triggerAction(label ?? "", formNameOf(this), action as ActionPlan | undefined);
  }

  protected update() {
    const variant = this.props.variant && VARIANTS.includes(this.props.variant) ? this.props.variant : DEFAULT_VARIANT;
    this.#button.className = `button button--${variant}`;
    this.#button.textContent = this.props.label ?? "";
    this.#button.disabled = !this.isInteractive;
  }
}
