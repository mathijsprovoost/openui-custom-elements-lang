/**
 * Which props of a component are slots: the ones whose schema can hold a component.
 *
 * Read from the library's JSON schema, where a prop that takes a component is a `$ref` to that
 * component's `$defs` entry, directly, inside `anyOf` / `oneOf` / `allOf`, or under array `items`
 * (nested arrays too). A prop that accepts anything (`z.any()`, an empty schema) is a slot as
 * well. Everything else, strings and string arrays included, is data. A component inside a plain
 * object (`[{ label, content: Text }]`) is not slotted: an object has no place in the DOM.
 */
import type { Library } from "./library.js";

const COMBINING_KEYWORDS = ["allOf", "anyOf", "oneOf"];

const COMPONENT_REF_PREFIX = "#/$defs/";

/** Schema keywords that constrain a value: a schema with none of them accepts anything. */
const CONSTRAINING_KEYWORDS = [
  "$ref",
  "allOf",
  "anyOf",
  "const",
  "enum",
  "items",
  "not",
  "oneOf",
  "properties",
  "type",
];

const NO_SLOTS: ReadonlySet<string> = new Set();

type Schema = Record<string, unknown> | boolean;

const slotPropsByLibrary = new WeakMap<Library, Map<string, ReadonlySet<string>>>();

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** Whether a value this schema accepts can be, or contain in arrays, a component of the library. */
const canHoldComponent = (schema: Schema | undefined, components: ReadonlySet<string>): boolean => {
  if (schema === true) return true;
  if (!isObject(schema)) return false;
  if (!CONSTRAINING_KEYWORDS.some((keyword) => keyword in schema)) return true;
  const ref = schema["$ref"];
  if (typeof ref === "string" && ref.startsWith(COMPONENT_REF_PREFIX)) {
    if (components.has(ref.slice(COMPONENT_REF_PREFIX.length))) return true;
  }
  for (const keyword of COMBINING_KEYWORDS) {
    const options = schema[keyword];
    if (Array.isArray(options) && options.some((option) => canHoldComponent(option as Schema, components))) {
      return true;
    }
  }
  return canHoldComponent(schema["items"] as Schema | undefined, components);
};

const readSlotProps = (library: Library): Map<string, ReadonlySet<string>> => {
  const components = new Set(Object.keys(library.components));
  const defs = (library.toJSONSchema() as { $defs?: Record<string, Schema> }).$defs ?? {};
  const slotProps = new Map<string, ReadonlySet<string>>();
  for (const name of components) {
    const definition = defs[name];
    const properties = isObject(definition) && isObject(definition["properties"]) ? definition["properties"] : {};
    const slots = Object.entries(properties)
      .filter(([, schema]) => canHoldComponent(schema as Schema, components))
      .map(([prop]) => prop);
    slotProps.set(name, new Set(slots));
  }
  return slotProps;
};

/** The slot props of a library component, read once per library. */
export const slotPropsOf = (library: Library, typeName: string): ReadonlySet<string> => {
  let slotProps = slotPropsByLibrary.get(library);
  if (!slotProps) {
    slotProps = readSlotProps(library);
    slotPropsByLibrary.set(library, slotProps);
  }
  return slotProps.get(typeName) ?? NO_SLOTS;
};
