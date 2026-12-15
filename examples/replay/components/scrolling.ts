const ATTRIBUTE_ARIA_LABEL = "aria-label";
const ATTRIBUTE_ROLE = "role";
const ATTRIBUTE_TABINDEX = "tabindex";
/** Rounding can make the content a pixel larger than a box that doesn't scroll. */
const TOLERANCE = 1;

/**
 * Let the keyboard reach `box` while its content scrolls: not every browser makes a scrolling box
 * focusable by itself. `name` is for a box without a role and a name of its own. `check` is for a
 * change of the content that resizes neither the box nor `contents`.
 */
export const watchScrolling = (box: HTMLElement, contents: Element[], name?: () => string) => {
  const check = () => {
    const isScrolling =
      box.scrollHeight - box.clientHeight > TOLERANCE || box.scrollWidth - box.clientWidth > TOLERANCE;
    const attributes = { [ATTRIBUTE_TABINDEX]: "0", ...(name && { [ATTRIBUTE_ARIA_LABEL]: name(), [ATTRIBUTE_ROLE]: "group" }) };
    for (const [attribute, value] of Object.entries(attributes)) {
      if (isScrolling) box.setAttribute(attribute, value);
      else box.removeAttribute(attribute);
    }
  };
  const observer = new ResizeObserver(check);
  for (const element of [box, ...contents]) observer.observe(element);
  return { check, stop: () => observer.disconnect() };
};
