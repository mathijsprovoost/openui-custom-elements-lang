# openui-custom-elements-lang

[![CI](https://github.com/mathijsprovoost/openui-custom-elements-lang/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/mathijsprovoost/openui-custom-elements-lang/actions/workflows/ci.yml)

Streaming [OpenUI Lang](https://www.openui.com/docs/openui-lang/syntax) renderer for web components: draws model output as your own custom elements, framework-free.

Built for the [Burn The Chat](https://www.burnthechat.com/leaderboard/?project=6ee6ef71-7900-49d2-81f2-1efc585dc777) buildathon, Renderer track.

**Try it live: [mathijs.pro/openui-playground](https://mathijs.pro/openui-playground/)**

**Watch the demo: [a 77-second video on YouTube](https://www.youtube.com/watch?v=pn2gA6NFVr8)**

![The example page. On the left, an OpenUI Lang program. On the right, the request it answers and the usage dashboard it draws: three figures, a bar chart and a table. The left half is in the light theme, the right half in the dark one.](docs/playground.png)

- **Your elements, no framework.** A component in the library names a custom element. Write it by hand or with any tool that outputs custom elements.
- **Stable while it streams.** An element is created once and updated in place, so focus, scroll position and CSS state survive every chunk. Parts a chunk didn't change aren't touched.
- **Real slots.** Nested components become light-DOM children, so elements place them with a native `<slot>`.
- **Forms, state, queries and actions** run on OpenUI's own runtime, `@openuidev/lang-core`.
- **One broken element doesn't break the reply.** It keeps its last good content, and the error is reported.

## Try the example

The example replays model replies with their recorded timing, so it needs no API key. Use it [online](https://mathijs.pro/openui-playground/), or run it yourself with Node 22.18 or later:

```sh
git clone https://github.com/mathijsprovoost/openui-custom-elements-lang.git
cd openui-custom-elements-lang
npm install
npm run example
```

Open the URL it prints, pick a source and press Play. You can also paste a program of your own. The code is in [`examples/replay`](examples/replay).

## Install

The package isn't on npm. Install it from GitHub, together with the two packages your library definitions use:

```sh
npm install github:mathijsprovoost/openui-custom-elements-lang @openuidev/lang-core@~1.3.0 zod
```

It ships as ES modules, for a bundler such as Vite.

## Usage

### 1. Write the elements

The renderer sets three properties on every element, in this order: `openui` (the message's runtime), `statementId` and `props`. While a reply streams, `props` is set again with each change, and any prop can still be missing.

```js
// elements.js
import { formNameOf, stateField } from "openui-custom-elements-lang";

class AppCard extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" }).innerHTML = "<h2></h2><slot></slot>";
  }

  set props({ title }) {
    this.shadowRoot.querySelector("h2").textContent = title ?? "";
  }
}

class AppInput extends HTMLElement {
  #props = {};
  #unsubscribe;

  constructor() {
    super();
    this.attachShadow({ mode: "open" }).innerHTML = "<label><span></span> <input></label>";
    this.input.addEventListener("input", () => this.field.setValue(this.input.value));
  }

  get input() {
    return this.shadowRoot.querySelector("input");
  }

  // A form field, or bound to a $variable when the program passes one as `value`
  get field() {
    return stateField(this, this.#props.name, this.#props.value);
  }

  set props(props) {
    this.#props = props;
    this.shadowRoot.querySelector("span").textContent = props.label ?? "";
    if (this.isConnected) this.update();
  }

  connectedCallback() {
    this.#unsubscribe = this.openui.subscribe(() => this.update());
    this.update();
  }

  disconnectedCallback() {
    this.#unsubscribe?.();
  }

  update() {
    this.input.disabled = this.openui.isStreaming;
    const value = String(this.field.value ?? "");
    if (this.input.value !== value) this.input.value = value;
  }
}

class AppButton extends HTMLElement {
  #props = {};

  constructor() {
    super();
    this.attachShadow({ mode: "open" }).innerHTML = "<button></button>";
    this.shadowRoot.querySelector("button").addEventListener("click", () => {
      if (this.openui.isStreaming) return;
      this.openui.triggerAction(this.#props.label ?? "", formNameOf(this), this.#props.action);
    });
  }

  set props(props) {
    this.#props = props;
    this.shadowRoot.querySelector("button").textContent = props.label ?? "";
  }
}

customElements.define("app-card", AppCard);
customElements.define("app-input", AppInput);
customElements.define("app-button", AppButton);
```

### 2. Describe them in a library

```js
// library.js
import { action } from "@openuidev/lang-core";
import { reactive } from "@openuidev/lang-core/runtime";
import { createLibrary, defineComponent } from "openui-custom-elements-lang";
import { z } from "zod";

const Input = defineComponent({
  name: "Input",
  props: z.object({ name: z.string(), label: z.string(), value: reactive(z.string().optional()) }),
  description: "A single-line text field",
  component: "app-input",
});

const Button = defineComponent({
  name: "Button",
  props: z.object({ label: z.string(), action: action().optional() }),
  description: "A button that runs its action",
  component: "app-button",
});

const Card = defineComponent({
  name: "Card",
  props: z.object({ title: z.string(), children: z.array(z.union([z.string(), Input.ref, Button.ref])) }),
  description: "A titled group of content",
  component: "app-card",
});

export const library = createLibrary({ root: "Card", components: [Card, Input, Button] });

// The system prompt that teaches the model these components. This file needs no DOM,
// so a server can import it.
export const systemPrompt = library.prompt();
```

### 3. Stream a reply into the page

```js
// chat.js
import "openui-custom-elements-lang/define";
import "./elements.js";
import { library } from "./library.js";

export const showReply = async (container, textStream) => {
  const renderer = document.createElement("openui-renderer");
  renderer.library = library;
  renderer.streaming = true;
  renderer.addEventListener("openui-action", (event) => {
    console.log(event.detail.humanFriendlyMessage, event.detail.formState);
  });
  container.append(renderer);

  let response = "";
  for await (const text of textStream) {
    response += text;
    renderer.response = response;
  }
  renderer.streaming = false;
  return renderer;
};
```

`textStream` is anything that yields text, such as the text deltas of your model's SDK.

## API

### `<openui-renderer>`

Registered by `import "openui-custom-elements-lang/define"`. It draws into its own light DOM, so the page's styles apply.

| Property | |
| --- | --- |
| `library` | The component library. Nothing renders without it. |
| `response` | The reply so far, always the whole text. |
| `streaming` | Whether the reply is still arriving. Also an attribute, for CSS. |
| `initialState` | State to restore: `$` keys are variables, other keys are form state. |
| `toolProvider` | Runs `Query()` and `Mutation()` calls: an object of functions, or an MCP client. |
| `queryErrors` | Read-only: the queries that failed. `retry()` fetches them again. |

| Event | `detail` |
| --- | --- |
| `openui-action` | What a button asked for, with the form's state. |
| `openui-state-update` | The state to store, to restore the message later. |
| `openui-error` | The current list of errors. Logged to the console unless you call `preventDefault()`. |
| `openui-parse-result` | The parsed program. |

While queries load, the element has `aria-busy="true"`.

### `createRenderer(container, inputs, callbacks)`

The same renderer without the element, for drawing into any element or shadow root. It returns `update(inputs)`, `retry()`, `settled()` and `destroy()`.

### For element authors

- `openui.subscribe(listener)` reports changes in streaming, state and queries. It returns the function that unsubscribes.
- `stateField(element, name, value)` reads and writes a field, whether it belongs to a form or is bound to a `$variable`.
- `formNameOf(element)` finds the form an element is drawn in. A form element marks itself by setting a `formName` property.
- `openui.reportError(element, error)` reports an error the renderer can't catch (see Known limits).

### How props become slots

A prop whose schema can hold a component is a slot. `children` fills the default slot, and any other prop fills the slot with its name. Text in a named slot is wrapped in a `<span>`. Every prop, slots included, is also in `props`.

## Spec coverage

Measured with the OpenUI Lang 1.0 conformance fixtures from the `@openuidev/lang-core@1.3.0` release, in happy-dom. `npm run spec-coverage` runs them and writes this table.

<!-- spec-coverage:start -->

| Area | Parse and evaluate | Render | Interactions |
| --- | ---: | ---: | ---: |
| actions | 10/10 | 10/10 | 9/9 |
| editing | 5/5 | 5/5 | n/a |
| entry | 7/7 | 7/7 | n/a |
| errors | 12/12 | 12/12 | n/a |
| evaluation | 9/9 | 9/9 | n/a |
| grammar | 7/7 | 7/7 | n/a |
| state | 5/5 | 4/4 | 3/3 |
| streaming | 4/4 | 4/4 | n/a |
| **Total** | **59/59** | **58/58** | **12/12** |

<!-- spec-coverage:end -->

- **Parse and evaluate** is `lang-core`'s own test runner. It shows that this package uses the parser correctly, not that the renderer draws correctly.
- **Render** draws each program with this renderer, streaming cases chunk by chunk, and compares the resulting DOM with the expected tree. One case in `state` tests validation rules only and draws nothing.
- **Interactions** replays the fixtures' clicks and typing on real elements in `<openui-renderer>`. Only some cases define interactions.

## Known limits

- A component inside a plain object, such as `[{ label: "Tab", content: Card(…) }]`, isn't drawn. Use an item component instead.
- The renderer catches errors from an element's constructor, its `props` setter and its `openui.subscribe` listeners. It can't catch errors thrown elsewhere, for example in `connectedCallback` or an async update. Report those with `openui.reportError`.
- If an element is defined only after it was drawn, an error in its constructor goes to the browser's console instead of `openui-error`.

## Development

| Command | |
| --- | --- |
| `npm test` | Runs all tests, including the conformance fixtures |
| `npm run lint`, `npm run typecheck` | Static checks |
| `npm run example:build` | Builds the example |
| `npm run example:record -- dashboard` | Records a model reply for the example, through a logged-in [Claude Code](https://claude.com/claude-code) |
| `npm run spec-coverage` | Updates the coverage table above |

## License

[MIT](LICENSE). The conformance fixtures and the example's component definitions come from [OpenUI](https://github.com/thesysdev/openui) (MIT, Thesys Inc.). The example's fonts have their own licenses: [Plus Jakarta Sans](examples/replay/public/portfolio/font/OFL.txt) and [Hack](examples/replay/public/font/LICENSE.md).
