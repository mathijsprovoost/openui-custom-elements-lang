/** Registers `<openui-renderer>`. The package's only module with a side effect. */
import { OpenUIRendererElement } from "./renderer-element.js";

const TAG_NAME = "openui-renderer";

declare global {
  interface HTMLElementTagNameMap {
    [TAG_NAME]: OpenUIRendererElement;
  }
}

if (!customElements.get(TAG_NAME)) customElements.define(TAG_NAME, OpenUIRendererElement);

export { OpenUIRendererElement };
