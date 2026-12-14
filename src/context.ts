import type { EvaluationContext, Store } from "@openuidev/lang-core";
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
   * Called after a render that changed streaming, query loading, the store or query results. Not
   * called for chunks that only change text, so state readers stay idle while a reply streams.
   * Returns the unsubscribe function: call it in `disconnectedCallback`.
   */
  subscribe(listener: () => void): () => void;
}

/** The renderer's side of a handle: the handle, and a call to run after every render pass. */
export interface HandleControl {
  readonly handle: OpenUIHandle;
  /** Notify the subscribers when anything they read changed since the last call. */
  rendered(): void;
}

/** A handle over the renderer's latest output. `current` returns null before the first render. */
export const createHandle = (current: () => { tree: RendererTree; view: RendererView } | null): HandleControl => {
  const listeners = new Set<() => void>();
  let lastKey: unknown[] = [];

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
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };

  const rendered = () => {
    const out = current();
    if (!out) return;
    const { tree, view: latest } = out;
    const key = [
      latest.isStreaming,
      tree.isQueryLoading,
      latest.store.getSnapshot(),
      latest.queryManager.getSnapshot(),
    ];
    if (key.length === lastKey.length && key.every((part, i) => Object.is(part, lastKey[i]))) return;
    lastKey = key;
    for (const listener of [...listeners]) listener();
  };

  return { handle, rendered };
};
