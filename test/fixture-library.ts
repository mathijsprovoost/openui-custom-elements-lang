/// <reference types="node" />
/**
 * The conformance fixtures' test library (`fixtures/1.0/library.json`) as a library of custom
 * elements: `Stack` draws as `<fx-stack>`, `SelectItem` as `<fx-select-item>`. Parsing uses the
 * file's JSON schema as it is, as upstream's runners do; the zod schemas only carry each
 * component's prop keys, with the reactive mark on bindable props (signature `$binding<`).
 *
 * Form, Input and Button are interactive, as the README's "test renderers" ask: Form names the
 * form its fields belong to, Input is an `<input>` bound with `stateField`, Button a `<button>`
 * that triggers its action. Every other component is a plain element.
 */
import fs from "node:fs";
import path from "node:path";
import { defineAction, defineFunction, markReactive, type LibraryJSONSchema } from "@openuidev/lang-core";
import { z } from "zod/v4";
import {
  createLibrary,
  defineComponent,
  formNameOf,
  stateField,
  type Library,
  type OpenUIHandle,
  type TagName,
} from "../src/index.js";

type Dict = Record<string, unknown>;

export const FIXTURES_DIR = path.resolve(import.meta.dirname, "fixtures/1.0");

export const readFixture = (...parts: string[]) => fs.readFileSync(path.join(FIXTURES_DIR, ...parts), "utf8");

export const fixtureDirs = (...parts: string[]) =>
  fs
    .readdirSync(path.join(FIXTURES_DIR, ...parts), { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();

export const spec = JSON.parse(readFixture("library.json")) as {
  components: Record<string, { description: string; signature: string }>;
  root: string;
  schema: LibraryJSONSchema & { $defs: Record<string, { properties?: Dict }> };
};

/** `SelectItem` -> `fx-select-item` */
export const tagOf = (name: string): TagName => `fx-${name.replace(/[A-Z]/g, (c, i) => `${i ? "-" : ""}${c.toLowerCase()}`)}`;

/** Base for the fixture elements: keeps the renderer's properties and calls `update` on new props. */
class FixtureElement extends HTMLElement {
  openui?: OpenUIHandle;
  statementId?: string;
  #props: Dict = {};

  get props(): Dict {
    return this.#props;
  }

  set props(value: Dict) {
    this.#props = value;
    this.update();
  }

  update() {}
}

class FixtureForm extends FixtureElement {
  formName?: string;

  update() {
    this.formName = this.props["name"] as string;
  }
}

class FixtureInput extends FixtureElement {
  readonly input = document.createElement("input");
  #stop = () => {};

  constructor() {
    super();
    this.attachShadow({ mode: "open" }).append(this.input);
    this.input.addEventListener("input", () => this.#field().setValue(this.input.value));
  }

  #field() {
    return stateField(this, this.props["name"] as string, this.props["value"], "input");
  }

  connectedCallback() {
    this.#stop = this.openui?.subscribe(() => this.update()) ?? (() => {});
  }

  disconnectedCallback() {
    this.#stop();
  }

  update() {
    if (!this.openui || !this.isConnected) return;
    this.input.value = String(this.#field().value ?? "");
  }
}

class FixtureButton extends FixtureElement {
  readonly button = document.createElement("button");

  constructor() {
    super();
    this.attachShadow({ mode: "open" }).append(this.button);
    this.button.addEventListener("click", () => {
      const { action, label } = this.props;
      void this.openui?.triggerAction(label as string, formNameOf(this), action as never);
    });
  }

  update() {
    this.button.textContent = String(this.props["label"] ?? "");
  }
}

const ELEMENT_CLASSES: Record<string, CustomElementConstructor> = {
  Button: FixtureButton,
  Form: FixtureForm,
  Input: FixtureInput,
};

for (const name of Object.keys(spec.components)) {
  const tag = tagOf(name);
  if (!customElements.get(tag)) customElements.define(tag, class extends (ELEMENT_CLASSES[name] ?? FixtureElement) {});
}

/** Implementations of library.json's functions, which a client supplies. */
const upper = defineFunction({
  name: "Upper",
  description: "The text in upper case",
  params: z.object({ text: z.string() }),
  returns: z.string(),
  fn: ({ text }) => String(text ?? "").toUpperCase(),
});

const copyToClipboard = defineAction({
  name: "CopyToClipboard",
  description: "Copies text to the clipboard",
  params: z.object({ text: z.string() }),
});

const propsOf = (name: string, signature: string) => {
  const bindable = new Set([...signature.matchAll(/(\w+)\??: \$binding</g)].map((match) => match[1]));
  const shape = Object.keys(spec.schema.$defs[name]?.properties ?? {}).map((key) => {
    const schema = z.any();
    if (bindable.has(key)) markReactive(schema);
    return [key, schema] as const;
  });
  return z.object(Object.fromEntries(shape));
};

export const fixtureLibrary: Library = {
  ...createLibrary({
    actions: [copyToClipboard],
    components: Object.entries(spec.components).map(([name, { description, signature }]) =>
      defineComponent({ component: tagOf(name), description, name, props: propsOf(name, signature) }),
    ),
    functions: [upper],
    root: spec.root,
  }),
  toJSONSchema: () => spec.schema,
} as Library;
