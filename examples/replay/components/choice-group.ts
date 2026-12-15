import { isElementNode, type ElementNode, type StateField } from "@openuidev/lang-core";
import type { OpenUIElement, OpenUIHandle } from "openui-custom-elements-lang";
import { ERROR_ID, ERROR_MARKUP, FieldElement, LABEL_MARKUP } from "./field.js";

const ATTRIBUTE_ARIA_DESCRIBEDBY = "aria-describedby";
const ATTRIBUTE_ARIA_LABEL = "aria-label";
const ATTRIBUTE_ARIA_LABELLEDBY = "aria-labelledby";
const ATTRIBUTE_ROLE = "role";
const CLASS_CHOICE_FIELD = "choice-field";
const CLASS_WITH_DESCRIPTION = "choice-field--with-description";

/** One option as a group draws it. `key` is a radio's value, or a checkbox's or switch's name. */
export interface ChoiceItem {
  description: string;
  key: string;
  label: string;
}

/** What every group shares: the field's props plus its items, element nodes of the item component. */
interface GroupProps {
  items: unknown[];
  label: string;
  name: string;
  rules?: unknown;
  value?: unknown;
}

/** The item nodes that have streamed in. */
const itemNodes = (items: unknown[] | undefined): ElementNode[] =>
  (items ?? []).filter((item): item is ElementNode => isElementNode(item));

/** A string prop of an item that may still be streaming in. */
export const text = (value: unknown): string => (typeof value === "string" ? value : "");

/**
 * Base of RadioGroup, CheckBoxGroup and SwitchGroup: a `.choice-group` fieldset with the field's
 * label as its legend. As in react-ui, where the items render nothing, a group draws its options
 * itself, from its items' props, in its own shadow root. The item elements stay in the light DOM
 * without a slot to go to, so they show nothing, and all of a group's radios are in one tree,
 * where the browser groups them: one checked at a time, and the arrow keys move between them.
 */
export abstract class ChoiceGroupElement<Props extends GroupProps> extends FieldElement<Props> {
  /** The items last drawn, joined, so a store change doesn't rebuild them. */
  #drawn: string | null = null;
  #inputs: HTMLInputElement[] = [];
  #items = this.query<HTMLElement>(".choice-group__items");

  /** The control's class: `choice-field__control` for radios and checkboxes, `toggle__input` for switches. */
  protected abstract readonly controlClass: string;
  /** A role for each control, when its type alone doesn't say what it is (a switch). */
  protected readonly controlRole: string | null = null;
  protected abstract readonly inputType: "checkbox" | "radio";

  constructor() {
    super(`
      <fieldset class="choice-group" ${ATTRIBUTE_ARIA_DESCRIBEDBY}="${ERROR_ID}">
        <legend class="input-label">${LABEL_MARKUP}</legend>
        <div class="choice-group__content">
          <div class="choice-group__items"></div>
          <div class="choice-group__messages">${ERROR_MARKUP}</div>
        </div>
      </fieldset>
    `);
    this.#items.addEventListener("change", (event) => {
      if (event.target instanceof HTMLInputElement) this.onChange(event.target);
    });
  }

  /** The group's items as drawn: one per item node that has streamed in. */
  protected get items(): ChoiceItem[] {
    return itemNodes(this.props.items).map((node) => this.toItem(node.props));
  }

  /** Whether `item` is checked, from the stored value and the defaults. */
  protected abstract isChecked(item: ChoiceItem, field: StateField<unknown> | null): boolean;

  /** Store the change the user made to `input`. */
  protected abstract onChange(input: HTMLInputElement): void;

  protected abstract toItem(props: Record<string, unknown>): ChoiceItem;

  protected controls(): HTMLElement[] {
    return this.#inputs;
  }

  protected updateControls(field: StateField<unknown> | null) {
    const { items } = this;
    this.#draw(items);
    for (const [i, input] of this.#inputs.entries()) {
      const item = items[i];
      if (!item) continue;
      input.disabled = !this.isInteractive;
      input.checked = this.isChecked(item, field);
    }
  }

  #draw(items: ChoiceItem[]) {
    const key = JSON.stringify([this.props.name, items]);
    if (key === this.#drawn) return;
    this.#drawn = key;
    const fields = items.map((item, i) => this.#drawItem(item, i));
    this.#inputs = fields.map(({ input }) => input);
    this.#items.replaceChildren(...fields.map(({ field }) => field));
  }

  /**
   * A `.choice-field` label around the control, its label and its description. The control is
   * named by the label alone and described by the description, which the `<label>` would
   * otherwise add to its name.
   */
  #drawItem(item: ChoiceItem, i: number): { field: HTMLLabelElement; input: HTMLInputElement } {
    const labelId = `item-${i}-label`;
    const descriptionId = `item-${i}-description`;
    const field = document.createElement("label");
    field.className = CLASS_CHOICE_FIELD;
    const input = document.createElement("input");
    input.className = this.controlClass;
    input.type = this.inputType;
    input.name = this.inputType === "radio" ? (this.props.name ?? "") : item.key;
    input.value = item.key;
    const textPart = document.createElement("span");
    textPart.className = "choice-field__text";
    if (item.label) {
      const label = document.createElement("span");
      label.className = "choice-field__label";
      label.id = labelId;
      label.textContent = item.label;
      textPart.append(label);
      input.setAttribute(ATTRIBUTE_ARIA_LABELLEDBY, labelId);
    } else {
      input.setAttribute(ATTRIBUTE_ARIA_LABEL, item.key);
    }
    if (item.description) {
      const description = document.createElement("span");
      description.className = "choice-field__description";
      description.id = descriptionId;
      description.textContent = item.description;
      textPart.append(description);
      field.classList.add(CLASS_WITH_DESCRIPTION);
      input.setAttribute(ATTRIBUTE_ARIA_DESCRIBEDBY, `${descriptionId} ${ERROR_ID}`);
    } else {
      input.setAttribute(ATTRIBUTE_ARIA_DESCRIBEDBY, ERROR_ID);
    }
    if (this.controlRole) input.setAttribute(ATTRIBUTE_ROLE, this.controlRole);
    field.append(input, textPart);
    return { field, input };
  }
}

/**
 * Base of CheckBoxGroup and SwitchGroup, whose value is an object of item name to checked, as in
 * react-ui: an item not stored yet takes its `defaultChecked`. That aggregate is also what the
 * rules check, so a required group with an item checked by default passes untouched. The defaults
 * are stored once streaming ends, every item included (false when it has no `defaultChecked`),
 * so an untouched group sends what it shows.
 */
export abstract class AggregateGroupElement<Props extends GroupProps> extends ChoiceGroupElement<Props> {
  protected readonly inputType = "checkbox";

  protected defaultValue(): Record<string, boolean> | undefined {
    const defaults = this.#aggregate(null);
    return Object.keys(defaults).length > 0 ? defaults : undefined;
  }

  protected fieldValue(field: StateField<unknown>): Record<string, boolean> {
    return this.#aggregate(field);
  }

  protected isChecked(item: ChoiceItem, field: StateField<unknown> | null): boolean {
    return this.#aggregate(field)[item.key] ?? false;
  }

  protected onChange(input: HTMLInputElement) {
    this.setValue({ ...this.#aggregate(this.field()), [input.name]: input.checked });
    if (this.rules.length > 0) this.validate();
  }

  protected toItem(props: Record<string, unknown>): ChoiceItem {
    return { description: text(props.description), key: text(props.name), label: text(props.label) };
  }

  #aggregate(field: StateField<unknown> | null): Record<string, boolean> {
    const stored = field?.value;
    const isRecord = typeof stored === "object" && stored !== null;
    const nodes = itemNodes(this.props.items);
    return Object.fromEntries(
      nodes.map(({ props }) => {
        const name = text(props.name);
        const storedValue = isRecord ? (stored as Record<string, unknown>)[name] : undefined;
        const isChecked = typeof storedValue === "boolean" ? storedValue : props.defaultChecked === true;
        return [name, isChecked];
      }),
    );
  }
}

/**
 * The item components (RadioItem, CheckBoxItem, SwitchItem): their group draws them from their
 * props, so the elements draw nothing. They are defined all the same, so the renderer can give
 * them their props.
 */
class ChoiceItemElement extends HTMLElement implements OpenUIElement {
  openui?: OpenUIHandle;
  props?: Record<string, unknown>;
  statementId?: string;
}

export class UiCheckBoxItem extends ChoiceItemElement {}
export class UiRadioItem extends ChoiceItemElement {}
export class UiSwitchItem extends ChoiceItemElement {}
