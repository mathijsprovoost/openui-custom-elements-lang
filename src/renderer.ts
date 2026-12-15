/**
 * One message's renderer: drives lang-core's runtime and draws its tree into a container.
 *
 * As lang-core's headless reference driver: a permanent subscription that renders again, render
 * then mount (first time) or commit, render once more for what the commit changed, and a new
 * runtime for a new library. Inputs are batched: every change within one task renders once, in a
 * microtask.
 */
import {
  createRendererRuntime,
  type RendererCallbacks,
  type RendererRuntime,
  type RendererTree,
  type RendererView,
  type ToolProviderInput,
} from "@openuidev/lang-core/runtime";
import { createHandle, type OpenUIHandle } from "./context.js";
import type { Library } from "./library.js";
import { componentNameOf, placeChildren, removeItem, renderItem, type MountContext, type Rendered } from "./mount.js";

/** What a listener's error names as its component: the runtime can't tell which element subscribed. */
const LISTENER_COMPONENT = "(openui.subscribe listener)";

/** What a message renders. */
export interface RendererInputs {
  /** Fixed for a runtime's life: another library starts a new runtime and draws afresh. */
  library: Library;
  /** Raw response: OpenUI Lang code, or a stored message with protocol markers. */
  response?: string | null;
  /** Whether the model is still streaming. Components disable interactions meanwhile. */
  isStreaming?: boolean;
  /** State to restore: `$`-prefixed keys are bindings, everything else is form state. */
  initialState?: Record<string, unknown>;
  /** Tool provider for `Query()` and `Mutation()`: a function map or an MCP client. */
  toolProvider?: ToolProviderInput;
}

export interface Renderer {
  /** The handle every element receives as `openui`. */
  readonly handle: OpenUIHandle;
  /** The latest tree, or null before the first render. */
  readonly tree: RendererTree | null;
  /** The latest view, or null before the first render. */
  readonly view: RendererView | null;
  /** Merge new inputs and render them in a microtask, once for all changes made in this task. */
  update(inputs: Partial<RendererInputs>): void;
  /** Refetch the failed queries. */
  retry(): void;
  /** Resolves once every scheduled render, including those a store or query change scheduled, ran. */
  settled(): Promise<void>;
  /** Remove what the renderer drew and release the runtime. Later updates do nothing. */
  destroy(): void;
}

/**
 * Render a message into `container` (an element, a shadow root or a fragment). Only the nodes
 * the renderer creates are touched: other children of the container stay where they are.
 *
 * @param callbacks An object, or a function returning one, read on every call.
 */
export const createRenderer = (
  container: Node,
  inputs: RendererInputs,
  callbacks: RendererCallbacks | (() => RendererCallbacks) = {},
): Renderer => {
  const readCallbacks = typeof callbacks === "function" ? callbacks : () => callbacks;
  const document = container.ownerDocument ?? (container as Document);
  let current: RendererInputs = { ...inputs };
  let runtime: RendererRuntime | null = null;
  let runtimeLibrary: Library | null = null;
  let stopListening = () => {};
  let isMounted = false;
  let isDestroyed = false;
  let out: { tree: RendererTree; view: RendererView } | null = null;
  let root: Rendered = null;
  let pending: Promise<void> | null = null;

  const setRenderError: MountContext["setRenderError"] = (owner, failure) => runtime?.setRenderError(owner, failure);
  const control = createHandle(
    () => out,
    (listener, error) => setRenderError(listener, error === null ? null : { component: LISTENER_COMPONENT, error }),
    (element, error) => setRenderError(element, error === null ? null : { component: componentNameOf(element), error }),
  );
  const contextFor = (library: Library): MountContext => ({
    document,
    epoch: 0,
    failures: new Set(),
    handle: control.handle,
    library,
    managed: new WeakSet(),
    setRenderError,
  });
  let context = contextFor(current.library);

  const schedule = () => {
    if (isDestroyed || pending) return;
    pending = Promise.resolve().then(() => {
      pending = null;
      if (!isDestroyed) renderPass();
    });
  };

  const clear = () => {
    removeItem(root, context);
    root = null;
  };

  // The library is fixed for a runtime's life: another library gets a new runtime and new elements.
  const start = (library: Library): RendererRuntime => {
    stopListening();
    runtime?.unmount();
    clear();
    isMounted = false;
    runtimeLibrary = library;
    context = contextFor(library);
    const created = createRendererRuntime({
      library,
      initialState: () => current.initialState,
      toolProvider: () => current.toolProvider,
      callbacks: readCallbacks,
    });
    stopListening = created.subscribe(schedule);
    runtime = created;
    return created;
  };

  // Draw the latest render. A change subscribers see (streaming, store, queries) is a new epoch,
  // in which elements that failed try again.
  const draw = () => {
    if (control.rendered()) context.epoch++;
    root = renderItem(root, out?.tree.root ?? null, undefined, context);
    placeChildren(container, [root], context);
  };

  const renderPass = () => {
    const { library, response = null, isStreaming = false } = current;
    const active = runtime && runtimeLibrary === library ? runtime : start(library);
    out = active.render(response, isStreaming);
    draw();
    if (isMounted) {
      active.commit();
    } else {
      isMounted = true;
      active.mount();
    }
    // What the commit changed (state defaults, queries registered) renders now, not a task later
    out = active.render(response, isStreaming);
    draw();
  };

  schedule();

  return {
    handle: control.handle,
    get tree() {
      return out?.tree ?? null;
    },
    get view() {
      return out?.view ?? null;
    },
    update(next) {
      if (isDestroyed) return;
      current = { ...current, ...next };
      schedule();
    },
    retry() {
      runtime?.retry();
    },
    async settled() {
      while (pending) await pending;
    },
    destroy() {
      if (isDestroyed) return;
      isDestroyed = true;
      stopListening();
      runtime?.unmount();
      clear();
    },
  };
};
