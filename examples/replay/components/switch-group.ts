import type { z } from "zod/v4";
import type { SwitchGroupSchema } from "../definitions.js";
import { AggregateGroupElement } from "./choice-group.js";

/**
 * On/off switches, drawn as toggles. A switch group has no rules, so its
 * label has no marker: it can't be required, and a switch has nothing to leave blank.
 */
export class UiSwitchGroup extends AggregateGroupElement<z.infer<typeof SwitchGroupSchema>> {
  protected readonly componentType = "switch-group";
  protected readonly controlClass = "toggle__input";
  protected readonly controlRole = "switch";
  protected readonly hasMarker = false;
}
