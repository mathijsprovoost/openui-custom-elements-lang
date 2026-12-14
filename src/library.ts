import {
  createLibrary as coreCreateLibrary,
  defineComponent as coreDefineComponent,
  type DefinedAction,
  type DefinedComponent as CoreDefinedComponent,
  type Library as CoreLibrary,
  type LibraryDefinition as CoreLibraryDefinition,
} from "@openuidev/lang-core";
import type { $ZodObject } from "zod/v4/core";

/** A custom element's tag name. The platform requires a hyphen in it. */
export type TagName = `${string}-${string}`;

// lang-core's own `AnyAction`, which it does not export
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyAction = DefinedAction<any, string>;

/** A component whose renderer is the tag name of the custom element that draws it. */
export type DefinedComponent<T extends $ZodObject = $ZodObject> = CoreDefinedComponent<T, TagName>;

export type Library<A extends AnyAction = AnyAction> = CoreLibrary<TagName, A>;

export type LibraryDefinition<A extends AnyAction = AnyAction> = CoreLibraryDefinition<TagName, A>;

/**
 * Define a component: its name, props schema and description (for the prompt), and the tag name
 * of the custom element that draws it. The element is the app's own; this package defines none.
 *
 * @example
 * ```ts
 * const Card = defineComponent({
 *   name: "Card",
 *   props: z.object({ title: z.string(), children: z.array(z.any()) }),
 *   description: "A titled group of content",
 *   component: "app-card",
 * });
 * ```
 */
export const defineComponent = <T extends $ZodObject>(config: {
  component: TagName;
  description: string;
  name: string;
  props: T;
}): DefinedComponent<T> => coreDefineComponent<T, TagName>(config);

/** Create a component library from defined components, functions and custom actions. */
export const createLibrary = <A extends AnyAction = never>(input: LibraryDefinition<A>): Required<Library<A>> =>
  coreCreateLibrary<TagName, A>(input);
