/**
 * Set `keys` on `host` again through its class. A property set before the element's definition
 * upgrades it is the element's own, and hides the class's accessor of the same name.
 */
export const reapplyProperties = (host: HTMLElement, keys: readonly string[]) => {
  const properties = host as unknown as Record<string, unknown>;
  for (const key of keys) {
    if (!Object.hasOwn(host, key)) continue;
    const value = properties[key];
    delete properties[key];
    properties[key] = value;
  }
};
