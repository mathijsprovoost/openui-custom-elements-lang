/**
 * The example's library: each definition with the tag name of the custom element that draws it.
 * No DOM here either, so the recorder can build the prompt with `library.prompt(promptOptions)`.
 * The elements themselves are registered by `components/index.ts`.
 */
import { createLibrary, defineComponent } from "openui-custom-elements-lang";
import { definitions } from "./definitions.js";

export const library = createLibrary({
  root: "Stack",
  components: [
    defineComponent({ ...definitions.Stack, component: "ui-stack" }),
    defineComponent({ ...definitions.Row, component: "ui-row" }),
    defineComponent({ ...definitions.Card, component: "ui-card" }),
    defineComponent({ ...definitions.TextContent, component: "ui-text-content" }),
    defineComponent({ ...definitions.Callout, component: "ui-callout" }),
    defineComponent({ ...definitions.Stat, component: "ui-stat" }),
    defineComponent({ ...definitions.Table, component: "ui-table" }),
    defineComponent({ ...definitions.Form, component: "ui-form" }),
    defineComponent({ ...definitions.Input, component: "ui-input" }),
    defineComponent({ ...definitions.Select, component: "ui-select" }),
    defineComponent({ ...definitions.Textarea, component: "ui-textarea" }),
    defineComponent({ ...definitions.Button, component: "ui-button" }),
  ],
});
