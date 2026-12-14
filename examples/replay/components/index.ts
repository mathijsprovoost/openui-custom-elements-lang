/** Registers the example's custom elements, under the tag names `library.ts` gives them. */
import { UiButton } from "./button.js";
import { UiCallout } from "./callout.js";
import { UiCard } from "./card.js";
import { UiForm } from "./form.js";
import { UiInput } from "./input.js";
import { UiRow } from "./row.js";
import { UiSelect } from "./select.js";
import { UiStack } from "./stack.js";
import { UiStat } from "./stat.js";
import { UiTable } from "./table.js";
import { UiTextContent } from "./text-content.js";
import { UiTextarea } from "./textarea.js";

const ELEMENTS: Record<string, CustomElementConstructor> = {
  "ui-button": UiButton,
  "ui-callout": UiCallout,
  "ui-card": UiCard,
  "ui-form": UiForm,
  "ui-input": UiInput,
  "ui-row": UiRow,
  "ui-select": UiSelect,
  "ui-stack": UiStack,
  "ui-stat": UiStat,
  "ui-table": UiTable,
  "ui-text-content": UiTextContent,
  "ui-textarea": UiTextarea,
};

for (const [tag, element] of Object.entries(ELEMENTS)) {
  if (!customElements.get(tag)) customElements.define(tag, element);
}
