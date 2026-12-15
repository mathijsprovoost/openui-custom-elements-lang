/**
 * Props schemas, names and descriptions of the example's components, and the prompt options the
 * recorder builds the system prompt from. No DOM: the recorder imports this file in Node.
 *
 * Ported from OpenUI's Vue example (`examples/app-frameworks/vue/app/components/openui/definitions.ts`,
 * commit c279b04), copyright (c) 2011-2024 Thesys Inc., MIT license. Changes: `action` and
 * `reactive` come from lang-core (`reactive` from its `/runtime` entry) instead of vue-lang, and
 * Chart, which draws four types through a chart library, is replaced by BarChart: the same labels
 * and series, with a prefix and suffix for the values. Card also takes an Input, because the
 * greeting example puts one there, and a SwitchGroup, because a switch takes effect at once:
 * choices sent with a Form's button are checkboxes.
 *
 * RadioGroup, CheckBoxGroup and SwitchGroup, with their items, come from OpenUI's react-ui
 * (`packages/react-ui/src/genui-lib/`, the same commit and license). Changes: each group takes a
 * `label` as its second prop, as Input does, SwitchGroup leaves out its `variant`, and the
 * descriptions are written for the prompt (react-ui's are empty).
 *
 * Positional arguments follow each schema's key order.
 */
import { action, type PromptOptions } from "@openuidev/lang-core";
import { reactive } from "@openuidev/lang-core/runtime";
import { z } from "zod/v4";

const rules = z
  .object({
    required: z.boolean().optional(),
    email: z.boolean().optional(),
    url: z.boolean().optional(),
    numeric: z.boolean().optional(),
    min: z.number().optional(),
    max: z.number().optional(),
    minLength: z.number().optional(),
    maxLength: z.number().optional(),
    pattern: z.string().optional(),
  })
  .optional();

export const ButtonSchema = z.object({
  label: z.string(),
  action: action().optional(),
  variant: z.enum(["primary", "secondary", "outline"]).optional(),
});

export const CalloutSchema = z.object({
  variant: z.enum(["info", "success", "warning", "error"]),
  title: z.string(),
  description: z.string().optional(),
});

export const TextContentSchema = z.object({
  text: z.string(),
});

export const StatSchema = z.object({
  label: z.string(),
  value: z.string(),
  change: z.string().optional(),
  trend: z.enum(["up", "down", "neutral"]).optional(),
});

export const TableSchema = z.object({
  columns: z.array(z.string()),
  rows: z.array(z.array(z.union([z.string(), z.number()]))),
  caption: z.string().optional(),
});

export const BarChartSchema = z.object({
  labels: z.array(z.string()),
  series: z.array(z.object({ name: z.string(), values: z.array(z.number()) })),
  title: z.string().optional(),
  prefix: z.string().optional(),
  suffix: z.string().optional(),
});

export const InputSchema = z.object({
  name: z.string(),
  label: z.string(),
  placeholder: z.string().optional(),
  type: z.enum(["text", "email", "number", "password", "url"]).optional(),
  rules,
  value: reactive(z.string().optional()),
});

export const SelectSchema = z.object({
  name: z.string(),
  label: z.string(),
  options: z.array(z.string()),
  placeholder: z.string().optional(),
  rules,
  value: reactive(z.string().optional()),
});

export const TextareaSchema = z.object({
  name: z.string(),
  label: z.string(),
  placeholder: z.string().optional(),
  rules,
  value: reactive(z.string().optional()),
});

export const RadioItemSchema = z.object({
  label: z.string(),
  description: z.string(),
  value: z.string(),
});

export const CheckBoxItemSchema = z.object({
  label: z.string(),
  description: z.string(),
  name: z.string(),
  defaultChecked: z.boolean().optional(),
});

export const SwitchItemSchema = z.object({
  label: z.string().optional(),
  description: z.string().optional(),
  name: z.string(),
  defaultChecked: z.boolean().optional(),
});

export const RadioGroupSchema = z.object({
  name: z.string(),
  label: z.string(),
  items: z.array(RadioItemSchema),
  defaultValue: z.string().optional(),
  rules,
  value: reactive(z.string().optional()),
});

export const CheckBoxGroupSchema = z.object({
  name: z.string(),
  label: z.string(),
  items: z.array(CheckBoxItemSchema),
  rules,
  value: reactive(z.record(z.string(), z.boolean()).optional()),
});

export const SwitchGroupSchema = z.object({
  name: z.string(),
  label: z.string(),
  items: z.array(SwitchItemSchema),
  value: reactive(z.record(z.string(), z.boolean()).optional()),
});

export const FormSchema = z.object({
  name: z.string(),
  fields: z.array(
    z.union([InputSchema, SelectSchema, TextareaSchema, RadioGroupSchema, CheckBoxGroupSchema, SwitchGroupSchema]),
  ),
  buttons: z.array(ButtonSchema),
});

// Card and Row nest each other: the getters let zod resolve them lazily.
export const CardSchema = z.object({
  title: z.string(),
  get children() {
    return z.array(
      z.union([
        TextContentSchema,
        CalloutSchema,
        StatSchema,
        TableSchema,
        BarChartSchema,
        FormSchema,
        ButtonSchema,
        RowSchema,
        InputSchema,
        SwitchGroupSchema,
      ]),
    );
  },
  description: z.string().optional(),
});

export const RowSchema = z.object({
  get children() {
    return z.array(z.union([StatSchema, ButtonSchema, CardSchema, CalloutSchema]));
  },
});

export const StackSchema = z.object({
  children: z.array(
    z.union([
      CardSchema,
      RowSchema,
      TextContentSchema,
      CalloutSchema,
      StatSchema,
      TableSchema,
      BarChartSchema,
      FormSchema,
      ButtonSchema,
    ]),
  ),
  gap: z.enum(["sm", "md", "lg"]).optional(),
});

export const definitions = {
  Stack: {
    name: "Stack",
    props: StackSchema,
    description: "Vertical layout. Use as the root of every response. gap: sm, md (default) or lg.",
  },
  Row: {
    name: "Row",
    props: RowSchema,
    description: "Horizontal layout that wraps on small screens. Use it to place Stat tiles, Buttons or Cards side by side.",
  },
  Card: {
    name: "Card",
    props: CardSchema,
    description: "A titled card that groups related content, with an optional description under the title.",
  },
  TextContent: {
    name: "TextContent",
    props: TextContentSchema,
    description: "A block of text. Supports markdown: bold, italics, lists, links and inline code.",
  },
  Callout: {
    name: "Callout",
    props: CalloutSchema,
    description: "A highlighted message for tips, results, warnings or errors.",
  },
  Stat: {
    name: "Stat",
    props: StatSchema,
    description: 'A KPI tile: a label, a big value, and an optional change such as "+12%" with its trend.',
  },
  Table: {
    name: "Table",
    props: TableSchema,
    description: "A data table. Every row has one cell per column.",
  },
  BarChart: {
    name: "BarChart",
    props: BarChartSchema,
    description:
      'Horizontal bars that compare numbers, e.g. per team or per week. Use one or two series: a second one compares each label with another period or group. prefix and suffix go around every value, e.g. "$" and "k".',
  },
  Form: {
    name: "Form",
    props: FormSchema,
    description: "A form with input fields and its buttons. The name identifies the form in the submitted data.",
  },
  Input: {
    name: "Input",
    props: InputSchema,
    description: "A single-line text field, inside a Form, or directly in a Card when it is bound to a $variable.",
  },
  Select: {
    name: "Select",
    props: SelectSchema,
    description: "A dropdown to pick one of the options, inside a Form.",
  },
  Textarea: {
    name: "Textarea",
    props: TextareaSchema,
    description: "A multi-line text field inside a Form.",
  },
  RadioGroup: {
    name: "RadioGroup",
    props: RadioGroupSchema,
    description:
      "Radio buttons to pick exactly one of its RadioItems, inside a Form. defaultValue is the value picked at the start.",
  },
  RadioItem: {
    name: "RadioItem",
    props: RadioItemSchema,
    description: "One option of a RadioGroup: its label, a short description, and the value stored when it is picked.",
  },
  CheckBoxGroup: {
    name: "CheckBoxGroup",
    props: CheckBoxGroupSchema,
    description:
      "Checkboxes to pick any number of its CheckBoxItems, or to turn options on or off, inside a Form. Its value maps each item's name to true or false; {required: true} asks for at least one.",
  },
  CheckBoxItem: {
    name: "CheckBoxItem",
    props: CheckBoxItemSchema,
    description:
      "One checkbox of a CheckBoxGroup: its label, a short description, the name its state is stored under, and whether it starts checked.",
  },
  SwitchGroup: {
    name: "SwitchGroup",
    props: SwitchGroupSchema,
    description:
      "On/off switches that take effect immediately, directly in a Card and bound to a $variable. For choices sent with a Form's button, use CheckBoxGroup. Its value maps each item's name to true or false.",
  },
  SwitchItem: {
    name: "SwitchItem",
    props: SwitchItemSchema,
    description:
      "One switch of a SwitchGroup: an optional label and description, the name its state is stored under, and whether it starts on.",
  },
  Button: {
    name: "Button",
    props: ButtonSchema,
    description:
      "A button that runs its action. Without an action it sends its label to the assistant. A primary button in a Form validates the form first.",
  },
};

export const promptOptions: PromptOptions = {
  preamble:
    "You are a helpful assistant that answers with interactive UI. Every reply is an OpenUI Lang program: use cards, stats, tables, charts and forms to make answers easy to scan, and keep the text short.",
  additionalRules: [
    "Always use Stack as the root and write root = Stack(...) first.",
    "Group related content in Cards with clear titles.",
    "Put Stat tiles and Buttons side by side in a Row.",
    "Every series of a BarChart has one value per label.",
    "In forms, every field has a name and a label; required fields use rules, e.g. {required: true}.",
    'Declare state with $name = default. Pass a $variable as a field\'s value to bind it, and use it in text with "Text " + $name so the text updates while the user types.',
    'End with 2 or 3 follow-up suggestions as Buttons with @ToAssistant("...") in a Row.',
  ],
  examples: [
    `User: Greet me as I type my name

root = Stack([card])
$name = ""
card = Card("Hello", [field, greeting])
field = Input("name", "Your name", "Ada", "text", {}, $name)
greeting = TextContent("Hello, " + ($name ? $name : "**stranger**") + "!")`,
    `User: How did sales do last month?

root = Stack([kpis, trend, followUps])
kpis = Row([s1, s2, s3])
s1 = Stat("Revenue", "$48.2k", "+12%", "up")
s2 = Stat("Orders", "1,284", "+4%", "up")
s3 = Stat("Refunds", "23", "-8%", "down")
trend = Card("Weekly revenue", [weeks])
weeks = BarChart(["W1", "W2", "W3", "W4"], [{name: "Revenue", values: [10.1, 11.4, 12.3, 14.4]}], "", "$", "k")
followUps = Row([b1, b2])
b1 = Button("Break down by region", @ToAssistant("Break down last month's sales by region"), "outline")
b2 = Button("Compare with last year", @ToAssistant("Compare last month's sales with the same month last year"), "outline")`,
    `User: I want to book a demo

root = Stack([card])
card = Card("Book a demo", [form], "We will get back to you within one business day.")
form = Form("demo", [name, email, size, notes], [submit])
name = Input("name", "Full name", "Ada Lovelace", "text", {required: true})
email = Input("email", "Work email", "ada@company.com", "email", {required: true, email: true})
size = Select("size", "Team size", ["1-10", "11-50", "51-200", "200+"], "Pick one", {required: true})
notes = Textarea("notes", "What would you like to see?", "Optional")
submit = Button("Request demo", @ToAssistant("Book a demo with these details"), "primary")`,
    `User: Set up my newsletter

root = Stack([card])
card = Card("Your newsletter", [form])
form = Form("newsletter", [email, frequency, topics, extras], [save])
email = Input("email", "Email", "ada@example.com", "email", {required: true, email: true})
frequency = RadioGroup("frequency", "How often", [weekly, monthly], "weekly", {required: true})
weekly = RadioItem("Weekly", "A short digest every Monday.", "weekly")
monthly = RadioItem("Monthly", "One longer issue at the start of the month.", "monthly")
topics = CheckBoxGroup("topics", "Topics", [product, events], {required: true})
product = CheckBoxItem("Product news", "New features and fixes.", "product", true)
events = CheckBoxItem("Events", "Meetups and webinars.", "events")
extras = CheckBoxGroup("extras", "Extras", [tips])
tips = CheckBoxItem("Tips", "A short tip at the end of each issue.", "tips", true)
save = Button("Save", @ToAssistant("Save my newsletter settings"), "primary")`,
    `User: What is the difference between REST and GraphQL?

root = Stack([intro, compare, tip, followUps])
intro = TextContent("Both are ways to build APIs. **REST** exposes resources at fixed URLs; **GraphQL** exposes one endpoint where the client asks for exactly the fields it needs.")
compare = Card("At a glance", [table])
table = Table(["", "REST", "GraphQL"], [["Endpoints", "Many", "One"], ["Over-fetching", "Common", "Rare"], ["Caching", "HTTP caching", "Needs a client cache"]])
tip = Callout("info", "Rule of thumb", "Pick REST for simple public APIs and GraphQL when many clients need different shapes of the same data.")
followUps = Row([b1, b2])
b1 = Button("Show a GraphQL query", @ToAssistant("Show me an example GraphQL query"), "outline")
b2 = Button("When to avoid GraphQL", @ToAssistant("When should I avoid GraphQL?"), "outline")`,
  ],
};
