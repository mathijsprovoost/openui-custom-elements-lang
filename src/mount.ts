/**
 * Turns the runtime's evaluated tree into custom elements, and keeps them while text streams in.
 *
 * - One element per node, created from the tag name its library component names. It receives
 *   `openui` (the handle), `statementId` and `props`, in that order, as properties.
 * - Slot props (props whose schema can hold a component, see `slots.ts`) are also rendered as the
 *   element's light-DOM children, nested arrays flattened: `children` into the default slot, any
 *   other prop into the slot named after it. Strings, numbers and booleans in them become text,
 *   wrapped in a `<span slot="…">` outside the default slot, since a text node cannot carry `slot`.
 *   Other props are data, in `props` only.
 * - Children are keyed by position, as vue-lang and react-lang key by index. A node of another
 *   type at a position replaces the element; the same type updates it in place.
 * - A node the chunk left unchanged (`rendersSame`) is skipped with its whole subtree: its element
 *   keeps the props object it has, and is not touched.
 * - Error boundary per element, as react-lang's and vue-lang's: when the element's constructor or
 *   its `props` setter throws, the element keeps its last good props (or, never created, the
 *   position draws nothing) and the error goes to the runtime (`setRenderError`, which ignores it
 *   while streaming). It retries when a different node arrives or the epoch changes (streaming
 *   ended, or the store or query results changed). Errors thrown later, such as in an async
 *   update or in `connectedCallback`, never reach the renderer: elements report them through
 *   `openui.reportError`.
 */
import { isElementNode, type ElementNode } from "@openuidev/lang-core";
import { rendersSame, type RenderFailure } from "@openuidev/lang-core/runtime";
import type { OpenUIHandle } from "./context.js";
import type { Library } from "./library.js";
import { slotPropsOf } from "./slots.js";
import { reapplyProperties } from "./upgrade.js";

const DEFAULT_SLOT_PROP = "children";
const PROPERTY_OPENUI = "openui";
const PROPERTY_PROPS = "props";
const PROPERTY_STATEMENT_ID = "statementId";

/** The properties the renderer sets on an element, in the order it sets them. */
const RENDERER_PROPERTIES = [PROPERTY_OPENUI, PROPERTY_STATEMENT_ID, PROPERTY_PROPS] as const;

/** A custom element the renderer draws a node with. */
export interface OpenUIElement extends HTMLElement {
  openui?: OpenUIHandle;
  /** The evaluated props: a new object whenever the node changed, the same one when it did not. */
  props?: Record<string, unknown>;
  /** The statement's name in the program (`header` in `header = Card(…)`); undefined inline. */
  statementId?: string;
}

/** What the renderer needs to draw nodes. */
export interface MountContext {
  readonly document: Document;
  /** Changes when streaming ends or starts, or the store or query results change: failed elements retry. */
  epoch: number;
  /** The positions that failed and wait for a retry. While any do, a new epoch walks unchanged subtrees too. */
  readonly failures: Set<object>;
  readonly handle: OpenUIHandle;
  readonly library: Library;
  /**
   * The nodes this renderer created. Only these are moved or removed: an element's own children
   * stay, and so do those of another renderer that draws into the same container.
   */
  readonly managed: WeakSet<Node>;
  /** The runtime's render-error channel: set or clear (null) one owner's failure. */
  readonly setRenderError: (owner: object, failure: RenderFailure | null) => void;
}

/** One node drawn as an element, with what it rendered into its slots, by prop name. */
interface RenderedElement {
  readonly host: OpenUIElement;
  /** The node the element shows: the last one it took without throwing. */
  node: ElementNode;
  readonly slots: Map<string, Rendered[]>;
  /** The node whose props the element threw on, and the epoch it threw in; null when none did. */
  failed: { epoch: number; node: ElementNode } | null;
  /** The epoch the element was last visited in. */
  epoch: number;
  /** Removed from the drawing: an error it causes from now on is nobody's to report. */
  isRemoved: boolean;
}

/** A position whose element threw while it was created: it draws nothing until a retry succeeds. */
interface RenderedFailure {
  readonly epoch: number;
  readonly failed: ElementNode;
}

/** Text drawn among an element's slotted children. */
interface RenderedText {
  readonly dom: Node;
  text: string;
}

/** What one position renders: an element, text, a failure, or nothing (null, or a component not in the library). */
export type Rendered = RenderedElement | RenderedText | RenderedFailure | null;

/** The component name of each element the renderer drew, for the errors it reports. */
const componentNames = new WeakMap<Element, string>();

const isRenderedElement = (item: Rendered): item is RenderedElement => item !== null && "host" in item;

const isRenderedFailure = (item: Rendered): item is RenderedFailure => item !== null && "failed" in item && !("host" in item);

const domOf = (item: Rendered): Node | null => {
  if (!item || isRenderedFailure(item)) return null;
  return "host" in item ? item.host : item.dom;
};

/** The library component an element the renderer drew draws, or its tag name. */
export const componentNameOf = (element: Element): string => componentNames.get(element) ?? element.localName;

const slotName = (prop: string): string | undefined => (prop === DEFAULT_SLOT_PROP ? undefined : prop);

/** What a slot prop's value puts in its slot, nested arrays flattened. */
const slotItems = (value: unknown): unknown[] => {
  if (value === null || value === undefined) return [];
  return Array.isArray(value) ? value.flat(Infinity) : [value];
};

/** Clear the errors reported for what a removed position rendered, its slotted content included. */
const clearErrors = (item: Rendered, context: MountContext) => {
  if (isRenderedFailure(item)) {
    context.failures.delete(item);
    context.setRenderError(item, null);
    return;
  }
  if (!isRenderedElement(item)) return;
  item.isRemoved = true;
  if (item.failed) context.failures.delete(item);
  context.setRenderError(item, null);
  context.setRenderError(item.host, null);
  for (const items of item.slots.values()) for (const child of items) clearErrors(child, context);
};

/** Remove what a position rendered from the DOM, and clear its errors. */
export const removeItem = (item: Rendered, context: MountContext) => {
  clearErrors(item, context);
  (domOf(item) as ChildNode | null)?.remove();
};

/**
 * Put the items' nodes into `parent` in order, after any children the renderer did not create.
 * Nodes already in place are not moved, so an element keeps its focus and is not reconnected.
 */
export const placeChildren = (parent: Node, items: Rendered[], { managed }: MountContext) => {
  const nextManaged = (node: Node | null): Node | null => {
    let current = node;
    while (current && !managed.has(current)) current = current.nextSibling;
    return current;
  };
  let cursor = nextManaged(parent.firstChild);
  for (const item of items) {
    const dom = domOf(item);
    if (!dom) continue;
    if (dom === cursor) {
      cursor = nextManaged(cursor.nextSibling);
      continue;
    }
    parent.insertBefore(dom, cursor);
  }
};

const createText = (text: string, slot: string | undefined, context: MountContext): RenderedText => {
  let dom: Node;
  if (slot === undefined) {
    dom = context.document.createTextNode(text);
  } else {
    const span = context.document.createElement("span");
    span.slot = slot;
    span.textContent = text;
    dom = span;
  }
  context.managed.add(dom);
  return { dom, text };
};

const updateText = (item: RenderedText, text: string) => {
  if (item.text === text) return;
  item.text = text;
  item.dom.textContent = text;
};

/** Render every slot prop into its slot, and drop the slots whose prop is gone. */
const renderSlots = (rendered: RenderedElement, context: MountContext) => {
  const slotProps = slotPropsOf(context.library, rendered.node.typeName);
  const filled = new Set<string>();
  for (const [prop, value] of Object.entries(rendered.node.props)) {
    if (!slotProps.has(prop)) continue;
    const items = slotItems(value);
    filled.add(prop);
    const previous = rendered.slots.get(prop) ?? [];
    const slot = slotName(prop);
    rendered.slots.set(
      prop,
      items.map((item, i) => renderItem(previous[i] ?? null, item, slot, context)),
    );
    for (const stale of previous.slice(items.length)) removeItem(stale, context);
  }
  for (const [prop, items] of rendered.slots) {
    if (filled.has(prop)) continue;
    for (const stale of items) removeItem(stale, context);
    rendered.slots.delete(prop);
  }
  placeChildren(rendered.host, [...rendered.slots.values()].flat(), context);
};

/** Give an element its properties again once its tag is defined, inside its error boundary. */
const upgradeWhenDefined = async (tag: string, rendered: RenderedElement, context: MountContext) => {
  await customElements.whenDefined(tag);
  try {
    reapplyProperties(rendered.host, RENDERER_PROPERTIES);
  } catch (error) {
    if (rendered.isRemoved) return;
    rendered.failed = { epoch: context.epoch, node: rendered.node };
    context.failures.add(rendered);
    context.setRenderError(rendered, { component: rendered.node.typeName, error });
  }
};

const createElement = (
  node: ElementNode,
  slot: string | undefined,
  context: MountContext,
): RenderedElement | RenderedFailure | null => {
  const tag = context.library.components[node.typeName]?.component;
  if (!tag) return null;
  let rendered: RenderedElement | null = null;
  try {
    // With `new`, because `createElement` reports a constructor's error to the window instead of
    // throwing it, and returns an HTMLUnknownElement
    const definition = customElements.get(tag);
    const host: OpenUIElement = definition ? new definition() : context.document.createElement(tag);
    context.managed.add(host);
    componentNames.set(host, node.typeName);
    if (slot !== undefined) host.slot = slot;
    rendered = { epoch: context.epoch, failed: null, host, isRemoved: false, node, slots: new Map() };
    host.openui = context.handle;
    host.statementId = node.statementId;
    // Children first, so an element that reads its slotted content when it gets props finds it
    renderSlots(rendered, context);
    host.props = node.props;
    if (!definition) void upgradeWhenDefined(tag, rendered, context);
    return rendered;
  } catch (error) {
    removeItem(rendered, context);
    const failure: RenderedFailure = { epoch: context.epoch, failed: node };
    context.failures.add(failure);
    context.setRenderError(failure, { component: node.typeName, error });
    return failure;
  }
};

/** Whether a failed node must be tried again: another node arrived, or the epoch changed. */
const shouldRetry = (failed: ElementNode, epoch: number, node: ElementNode, context: MountContext) =>
  epoch !== context.epoch || !rendersSame(failed, node);

const updateElement = (rendered: RenderedElement, node: ElementNode, context: MountContext) => {
  const isUnchanged = rendered.failed
    ? !shouldRetry(rendered.failed.node, rendered.failed.epoch, node, context)
    : rendersSame(rendered.node, node);
  const isNewEpoch = rendered.epoch !== context.epoch;
  rendered.epoch = context.epoch;
  if (isUnchanged) {
    // A failure below may retry in the new epoch: walk the slots, which sets no props
    if (isNewEpoch && context.failures.size > 0) renderSlots(rendered, context);
    return;
  }
  const good = rendered.node;
  rendered.node = node;
  if (rendered.host.statementId !== node.statementId) rendered.host.statementId = node.statementId;
  renderSlots(rendered, context);
  try {
    rendered.host.props = node.props;
  } catch (error) {
    // Show the last good node again, slots included, and report the failure
    rendered.failed = { epoch: context.epoch, node };
    context.failures.add(rendered);
    rendered.node = good;
    rendered.host.statementId = good.statementId;
    renderSlots(rendered, context);
    try {
      rendered.host.props = good.props;
    } catch {
      // The last good props throw now too: the element keeps whatever it shows
    }
    context.setRenderError(rendered, { component: node.typeName, error });
    return;
  }
  if (rendered.failed) {
    rendered.failed = null;
    context.failures.delete(rendered);
    context.setRenderError(rendered, null);
  }
};

/**
 * Render `value` at a position that last rendered `previous`: update it when it can stay, or
 * replace it. Returns what the position renders now; a replaced node is removed, not placed.
 */
export const renderItem = (
  previous: Rendered,
  value: unknown,
  slot: string | undefined,
  context: MountContext,
): Rendered => {
  if (isElementNode(value)) {
    if (isRenderedElement(previous) && previous.node.typeName === value.typeName) {
      updateElement(previous, value, context);
      return previous;
    }
    if (isRenderedFailure(previous) && !shouldRetry(previous.failed, previous.epoch, value, context)) {
      return previous;
    }
    removeItem(previous, context);
    return createElement(value, slot, context);
  }
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
    const text = String(value);
    if (previous && !isRenderedElement(previous) && !isRenderedFailure(previous)) {
      updateText(previous, text);
      return previous;
    }
    removeItem(previous, context);
    return createText(text, slot, context);
  }
  removeItem(previous, context);
  return null;
};
