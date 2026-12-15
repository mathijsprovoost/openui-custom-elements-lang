/**
 * Base for the example's elements: a shadow root that adopts the one shared stylesheet, and the
 * renderer's contract (`openui`, `statementId`, then `props`). Each element draws in `update`,
 * which runs on new props, on connect, and after renders that changed streaming or state.
 */
import type { OpenUIElement, OpenUIHandle } from "openui-custom-elements-lang";
import shadowCss from "../styles/shadow.css?inline";
import { revealItems } from "./reveal.js";

const noop = () => {};

/** Built once and adopted by every shadow root: the foundation and every component's CSS. */
const sheet = new CSSStyleSheet();
sheet.replaceSync(shadowCss);

export abstract class ExampleElement<Props extends object> extends HTMLElement implements OpenUIElement {
  openui?: OpenUIHandle;
  statementId?: string;
  protected readonly root: ShadowRoot;
  #props: Partial<Props> = {};
  #unsubscribe = noop;

  constructor(template: string) {
    super();
    this.root = this.attachShadow({ mode: "open" });
    this.root.adoptedStyleSheets = [sheet];
    this.root.innerHTML = template;
    revealItems(this.root);
  }

  /** Partial while the statement streams in: any prop can still be missing. */
  get props(): Partial<Props> {
    return this.#props;
  }

  set props(props: Partial<Props>) {
    this.#props = props;
    this.update();
  }

  /** True between the end of a response's streaming and the next one: controls can be used. */
  protected get isInteractive(): boolean {
    return this.openui !== undefined && !this.openui.isStreaming;
  }

  connectedCallback() {
    this.#unsubscribe = this.openui?.subscribe(() => this.update()) ?? noop;
    this.update();
  }

  disconnectedCallback() {
    this.#unsubscribe();
    this.#unsubscribe = noop;
  }

  /** The one element in the shadow root that matches `selector`. */
  protected query<T extends Element>(selector: string): T {
    const element = this.root.querySelector<T>(selector);
    if (!element) throw new Error(`${this.localName}: no ${selector} in the template`);
    return element;
  }

  protected abstract update(): void;
}

/** Show `text` in `element`, or hide the element when there is none. */
export const setOptionalText = (element: HTMLElement, text: string | undefined) => {
  element.textContent = text ?? "";
  element.hidden = !text;
};
