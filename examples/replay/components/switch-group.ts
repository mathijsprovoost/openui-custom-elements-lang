import type { z } from "zod/v4";
import type { SwitchGroupSchema } from "../definitions.js";
import { AggregateGroupElement } from "./choice-group.js";

/** On/off switches, drawn as penpot-design-to-code's toggle. A switch group has no rules. */
export class UiSwitchGroup extends AggregateGroupElement<z.infer<typeof SwitchGroupSchema>> {
  protected readonly componentType = "switch-group";
  protected readonly controlClass = "toggle__input";
  protected readonly controlRole = "switch";
}
