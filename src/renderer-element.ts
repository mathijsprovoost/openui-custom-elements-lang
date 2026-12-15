/**
 * `<openui-renderer>`: one message, drawn into the element's own light DOM, so the page's styles
 * reach the custom elements it draws. Register it with `import "openui-custom-elements-lang/define"`.
 *
 * Properties: `library` (required before anything renders), `response`, `streaming` (reflected
 * to the `streaming` attribute, for CSS), `initialState`, `toolProvider`. Each change renders
 * once in a microtask, together with the other changes of the same task.
 *
 * Events (bubbling and composed): `openui-action`, `openui-state-update`, `openui-error`,
 * `openui-parse-result`, with the runtime's callback argument as `detail`. An `openui-error`
 * with errors that no listener cancels (`preventDefault()`) is logged with `console.error`.
 *
 * While queries load, the element has `aria-busy="true"`.
 */
import type { OpenUIError } from "@openuidev/lang-core";
import type { RendererTree, RendererView, ToolProviderInput } from "@openuidev/lang-core/runtime";
import type { OpenUIHandle } from "./context.js";
import type { Library } from "./library.js";
import { createRenderer, type Renderer, type RendererInputs } from "./renderer.js";
import { reapplyProperties } from "./upgrade.js";

const ATTRIBUTE_ARIA_BUSY = "aria-busy";
const ATTRIBUTE_STREAMING = "streaming";
const EVENT_ACTION = "openui-action";
const EVENT_ERROR = "openui-error";
const EVENT_PARSE_RESULT = "openui-parse-result";
const EVENT_STATE_UPDATE = "openui-state-update";

/** The properties an app may have set before the element was defined. */
const INPUT_PROPERTIES = ["initialState", "library", "response", "streaming", "toolProvider"] as const;

export class OpenUIRendererElement extends HTMLElement {
  static observedAttributes = [ATTRIBUTE_STREAMING];

  #inputs: Partial<RendererInputs> = {};
  #renderer: Renderer | null = null;
  #stopBusy = () => {};

  get library(): Library | undefined {
    return this.#inputs.library;
  }

  set library(library: Library | undefined) {
    this.#set({ library });
  }

  get response(): string | null {
    return this.#inputs.response ?? null;
  }

  set response(response: string | null) {
    this.#set({ response });
  }

  get streaming(): boolean {
    return this.hasAttribute(ATTRIBUTE_STREAMING);
  }

  set streaming(isStreaming: boolean) {
    this.toggleAttribute(ATTRIBUTE_STREAMING, isStreaming);
  }

  get initialState(): Record<string, unknown> | undefined {
    return this.#inputs.initialState;
  }

  set initialState(initialState: Record<string, unknown> | undefined) {
    this.#set({ initialState });
  }

  get toolProvider(): ToolProviderInput | undefined {
    return this.#inputs.toolProvider;
  }

  set toolProvider(toolProvider: ToolProviderInput | undefined) {
    this.#set({ toolProvider });
  }

  /** The handle the drawn elements receive, or null while nothing renders. */
  get handle(): OpenUIHandle | null {
    return this.#renderer?.handle ?? null;
  }

  /** The latest tree, or null before the first render. */
  get tree(): RendererTree | null {
    return this.#renderer?.tree ?? null;
  }

  /** The latest view, or null before the first render. */
  get view(): RendererView | null {
    return this.#renderer?.view ?? null;
  }

  /** The failed queries: their fallback values must not be shown as current data. */
  get queryErrors(): OpenUIError[] {
    return this.#renderer?.tree?.queryErrors ?? [];
  }

  /** Refetch the failed queries. */
  retry() {
    this.#renderer?.retry();
  }

  /** Resolves once every scheduled render ran. */
  async settled(): Promise<void> {
    await this.#renderer?.settled();
  }

  connectedCallback() {
    reapplyProperties(this, INPUT_PROPERTIES);
    this.#start();
  }

  disconnectedCallback() {
    // A move is a disconnect and a connect in the same task: keep the message (and its state)
    queueMicrotask(() => {
      if (!this.isConnected) this.#stop();
    });
  }

  attributeChangedCallback(name: string) {
    if (name === ATTRIBUTE_STREAMING) this.#set({ isStreaming: this.streaming });
  }

  #set(inputs: Partial<RendererInputs>) {
    this.#inputs = { ...this.#inputs, ...inputs };
    if (this.#renderer) this.#renderer.update(inputs);
    else this.#start();
  }

  #start() {
    const { library } = this.#inputs;
    if (this.#renderer || !this.isConnected || !library) return;
    this.#renderer = createRenderer(this, { ...this.#inputs, library }, () => this.#callbacks);
    const { handle } = this.#renderer;
    this.#stopBusy = handle.subscribe(() => {
      if (handle.isQueryLoading) this.setAttribute(ATTRIBUTE_ARIA_BUSY, "true");
      else this.removeAttribute(ATTRIBUTE_ARIA_BUSY);
    });
  }

  #stop() {
    this.#stopBusy();
    this.#renderer?.destroy();
    this.#renderer = null;
    this.removeAttribute(ATTRIBUTE_ARIA_BUSY);
  }

  #dispatch(type: string, detail: unknown, isCancelable = false): boolean {
    return this.dispatchEvent(new CustomEvent(type, { bubbles: true, cancelable: isCancelable, composed: true, detail }));
  }

  readonly #callbacks = {
    onAction: (event: unknown) => this.#dispatch(EVENT_ACTION, event),
    onError: (errors: OpenUIError[]) => {
      const isUnhandled = this.#dispatch(EVENT_ERROR, errors, true);
      if (isUnhandled && errors.length > 0) console.error("[openui]", errors);
    },
    onParseResult: (result: unknown) => this.#dispatch(EVENT_PARSE_RESULT, result),
    onStateUpdate: (state: Record<string, unknown>) => this.#dispatch(EVENT_STATE_UPDATE, state),
  };
}
