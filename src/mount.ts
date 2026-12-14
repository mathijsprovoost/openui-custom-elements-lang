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
 */
import { isElementNode, type ElementNode } from "@openuidev/lang-core";
import { rendersSame } from "@openuidev/lang-core/runtime";
import type { OpenUIHandle } from "./context.js";
import type { Library } from "./library.js";
import { slotPropsOf } from "./slots.js";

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
  readonly handle: OpenUIHandle;
  readonly library: Library;
}

/** One node drawn as an element, with what it rendered into its slots, by prop name. */
interface RenderedElement {
  readonly host: OpenUIElement;
  node: ElementNode;
  readonly slots: Map<string, Rendered[]>;
}

/** Text drawn among an element's slotted children. */
interface RenderedText {
  readonly dom: Node;
  text: string;
}

/** What one position renders: an element, text, or nothing (null, or a component not in the library). */
export type Rendered = RenderedElement | RenderedText | null;

/** Nodes the renderer created. Only these are moved or removed: an element's own children stay. */
const managed = new WeakSet<Node>();

const isRenderedElement = (item: Rendered): item is RenderedElement => item !== null && "host" in item;

const domOf = (item: RenderedElement | RenderedText): Node => ("host" in item ? item.host : item.dom);

const slotName = (prop: string): string | undefined => (prop === DEFAULT_SLOT_PROP ? undefined : prop);

/** What a slot prop's value puts in its slot, nested arrays flattened. */
const slotItems = (value: unknown): unknown[] => {
  if (value === null || value === undefined) return [];
  return Array.isArray(value) ? value.flat(Infinity) : [value];
};

/**
 * Re-assign the renderer's properties after the element's definition upgrades it. Set before the
 * upgrade, they are the element's own properties and hide the class's accessors.
 */
const reapplyProperties = (host: OpenUIElement) => {
  const properties = host as unknown as Record<string, unknown>;
  for (const key of RENDERER_PROPERTIES) {
    if (!Object.hasOwn(host, key)) continue;
    const value = properties[key];
    delete properties[key];
    properties[key] = value;
  }
};

/** Remove what a position rendered from the DOM. */
export const removeItem = (item: Rendered) => {
  if (item) (domOf(item) as ChildNode).remove();
};

/**
 * Put the items' nodes into `parent` in order, after any children the renderer did not create.
 * Nodes already in place are not moved, so an element keeps its focus and is not reconnected.
 */
export const placeChildren = (parent: Node, items: Rendered[]) => {
  const nextManaged = (node: Node | null): Node | null => {
    let current = node;
    while (current && !managed.has(current)) current = current.nextSibling;
    return current;
  };
  let cursor = nextManaged(parent.firstChild);
  for (const item of items) {
    if (!item) continue;
    const dom = domOf(item);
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
  managed.add(dom);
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
    previous.slice(items.length).forEach(removeItem);
  }
  for (const [prop, items] of rendered.slots) {
    if (filled.has(prop)) continue;
    items.forEach(removeItem);
    rendered.slots.delete(prop);
  }
  placeChildren(rendered.host, [...rendered.slots.values()].flat());
};

const createElement = (
  node: ElementNode,
  slot: string | undefined,
  context: MountContext,
): RenderedElement | null => {
  const tag = context.library.components[node.typeName]?.component;
  if (!tag) return null;
  const host = context.document.createElement(tag) as OpenUIElement;
  managed.add(host);
  if (slot !== undefined) host.slot = slot;
  const rendered: RenderedElement = { host, node, slots: new Map() };
  host.openui = context.handle;
  host.statementId = node.statementId;
  // Children first, so an element that reads its slotted content when it gets props finds it
  renderSlots(rendered, context);
  host.props = node.props;
  if (!customElements.get(tag)) {
    void customElements.whenDefined(tag).then(() => reapplyProperties(host));
  }
  return rendered;
};

const updateElement = (rendered: RenderedElement, node: ElementNode, context: MountContext) => {
  if (rendersSame(rendered.node, node)) return;
  rendered.node = node;
  if (rendered.host.statementId !== node.statementId) rendered.host.statementId = node.statementId;
  renderSlots(rendered, context);
  rendered.host.props = node.props;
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
    removeItem(previous);
    return createElement(value, slot, context);
  }
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
    const text = String(value);
    if (previous && !isRenderedElement(previous)) {
      updateText(previous, text);
      return previous;
    }
    removeItem(previous);
    return createText(text, slot, context);
  }
  removeItem(previous);
  return null;
};
