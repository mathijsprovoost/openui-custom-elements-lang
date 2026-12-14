import { action } from "@openuidev/lang-core";
import { describe, expect, it } from "vitest";
import { z } from "zod/v4";
import { createLibrary, defineComponent } from "../src/index.js";
import { slotPropsOf } from "../src/slots.js";

const Text = defineComponent({
  name: "Text",
  props: z.object({ text: z.string() }),
  description: "Text",
  component: "probe-text",
});

const Image = defineComponent({
  name: "Image",
  props: z.object({ src: z.string() }),
  description: "Image",
  component: "probe-image",
});

const Panel = defineComponent({
  name: "Panel",
  props: z.object({
    action: action().optional(),
    anything: z.any(),
    children: z.array(z.union([Text.ref, Image.ref])),
    header: z.union([z.string(), Text.ref]).optional(),
    items: z.array(z.object({ content: Text.ref, label: z.string() })),
    nested: z.array(z.array(Text.ref)),
    one: Text.ref,
    tags: z.array(z.string()),
    title: z.string(),
  }),
  description: "Panel",
  component: "probe-panel",
});

const library = createLibrary({ components: [Panel, Text, Image], root: "Panel" });

describe("slot props, read from the library's JSON schema", () => {
  const slots = slotPropsOf(library, "Panel");

  it.each(["anything", "children", "header", "nested", "one"])("%s is a slot", (prop) => {
    expect(slots.has(prop)).toBe(true);
  });

  it.each(["action", "items", "tags", "title"])("%s is data", (prop) => {
    expect(slots.has(prop)).toBe(false);
  });

  it("gives a component without component props no slots", () => {
    expect([...slotPropsOf(library, "Text")]).toEqual([]);
  });

  it("gives a name the library does not have no slots", () => {
    expect([...slotPropsOf(library, "Missing")]).toEqual([]);
  });
});
