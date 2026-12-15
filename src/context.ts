import { resolveStateField, type EvaluationContext, type StateField, type Store } from "@openuidev/lang-core";
import type { RendererTree, RendererView, TriggerAction } from "@openuidev/lang-core/runtime";

/**
 * What a rendered element receives as its `openui` property: the message's runtime as components
 * read it. One handle per renderer, assigned before `props`. Its members read the latest render,
 * so an element can keep the handle for its whole life.
 */
export interface OpenUIHandle {
  /** Streaming, or a framed response not complete yet: components disable interactions. */
  readonly isStreaming: boolean;
  /** A query is waiting for generation or fetching. */
  readonly isQueryLoading: boolean;
  readonly store: Store;
  readonly evaluationContext: EvaluationContext;
  readonly triggerAction: TriggerAction;
  readonly getFieldValue: RendererView["getFieldValue"];
  readonly setFieldValue: RendererView["setFieldValue"];
  /** Persist a component's default; gated inside, so it is safe to call on every update. */
  readonly applyDefault: RendererView["applyDefault"];
  /**
   * Report an error the renderer cannot catch (one thrown later than the element's constructor
   * and `props` setter, such as in an async update), or clear it with null. Ignored while
   * streaming, as the runtime ignores every render error then.
   */
  reportError(element: Element, error: unknown): void;
  /**
   * Called after a render that changed streaming, query loading, the store or query results. Not
   * called for chunks that only change text, so state readers stay idle while a reply streams.
   * An error the listener throws is reported, and the other listeners and elements go on.
   * Returns the unsubscribe function: call it in `disconnectedCallback`.
   */
  subscribe(listener: () => void): () => void;
}

/** The renderer's side of a handle. */
export interface HandleControl {
  readonly handle: OpenUIHandle;
  /**
   * Run after every render: notifies the subscribers when anything they read changed since the
   * last call, and returns whether it did.
   */
  rendered(): boolean;
}

/**
 * A handle over the renderer's latest output. `current` returns null before the first render.
 * `reportListenerError` gets what a subscriber threw, and null once it runs well or unsubscribes.
 */
export const createHandle = (
  current: () => { tree: RendererTree; view: RendererView } | null,
  reportListenerError: (listener: () => void, error: unknown) => void,
  reportError: OpenUIHandle["reportError"],
): HandleControl => {
  const failedListeners = new Set<() => void>();
  const listeners = new Set<() => void>();
  let lastKey: unknown[] = [];

  const clearFailure = (listener: () => void) => {
    if (failedListeners.delete(listener)) reportListenerError(listener, null);
  };

  const view = (): RendererView => {
    const out = current();
    if (!out) throw new Error("openui: the handle is read before the first render");
    return out.view;
  };

  const handle: OpenUIHandle = {
    get isStreaming() {
      return view().isStreaming;
    },
    get isQueryLoading() {
      return current()?.tree.isQueryLoading ?? false;
    },
    get store() {
      return view().store;
    },
    get evaluationContext() {
      return view().evaluationContext;
    },
    triggerAction: (...args) => view().triggerAction(...args),
    getFieldValue: (...args) => view().getFieldValue(...args),
    setFieldValue: (...args) => view().setFieldValue(...args),
    applyDefault: (...args) => view().applyDefault(...args),
    reportError,
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
        clearFailure(listener);
      };
    },
  };

  const rendered = () => {
    const out = current();
    if (!out) return false;
    const { tree, view: latest } = out;
    const key = [
      latest.isStreaming,
      tree.isQueryLoading,
      latest.store.getSnapshot(),
      latest.queryManager.getSnapshot(),
    ];
    if (key.length === lastKey.length && key.every((part, i) => Object.is(part, lastKey[i]))) return false;
    lastKey = key;
    for (const listener of [...listeners]) {
      try {
        listener();
        clearFailure(listener);
      } catch (error) {
        failedListeners.add(listener);
        reportListenerError(listener, error);
      }
    }
    return true;
  };

  return { handle, rendered };
};

// ─── Forms and fields ───

/**
 * An element that draws a Form component. It sets `formName` to its `name` prop, and the fields
 * drawn inside it (slotted, or in its shadow root) belong to that form.
 */
export interface OpenUIFormElement extends HTMLElement {
  formName?: string;
}

/** The parent element, or the host when `element` is the top of a shadow root. */
const parentOf = (element: Element): Element | null =>
  element.parentElement ?? (element.getRootNode() as Partial<ShadowRoot>).host ?? null;

/**
 * The name of the form `element` is drawn in: the `formName` of the nearest ancestor that sets
 * one, crossing shadow roots. Undefined outside a form.
 */
export const formNameOf = (element: Element): string | undefined => {
  for (let current = parentOf(element); current; current = parentOf(current)) {
    const { formName } = current as OpenUIFormElement;
    if (typeof formName === "string") return formName;
  }
  return undefined;
};

/**
 * A component's field: bound to a `$variable` when `value` is a binding (a prop marked with
 * `reactive()`), else a form field under the form the element is drawn in (`formNameOf`). As
 * vue-lang's `useStateField`, without tracking: call it again when `props` change and from an
 * `openui.subscribe` listener, and read `value` from the new result.
 *
 * `componentType` is stored with a form field's value (`{ value, componentType }`), so the app can
 * tell fields apart; a binding stores the plain value.
 *
 * @example
 * ```ts
 * const field = stateField(this, this.props.name, this.props.value, "input");
 * input.value = String(field.value ?? "");
 * input.oninput = () => field.setValue(input.value);
 * ```
 */
export const stateField = <T = unknown>(
  element: Element & { openui?: OpenUIHandle },
  name: string,
  value?: unknown,
  componentType?: string,
): StateField<T> => {
  const handle = element.openui;
  if (!handle) throw new Error("openui: stateField needs an element the renderer drew");
  const formName = formNameOf(element);
  return resolveStateField<T>(
    name,
    value,
    handle.store,
    handle.evaluationContext,
    (fieldName) => handle.getFieldValue(formName, fieldName),
    (fieldName, next) => handle.setFieldValue(formName, componentType, fieldName, next),
  );
};
