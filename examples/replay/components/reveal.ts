/**
 * The reveal of new items (styles/components/reveal.css): an item of a `.reveal-items` slot stays
 * hidden until a share of it is in view. Items that come into view together start one after the
 * other, in reading order. Under reduced motion the CSS hides nothing and plays nothing.
 */
const ATTRIBUTE_REVEAL = "data-reveal";
/** Later items start together with this one, so a long reply isn't slow to appear. */
const ORDER_MAX = 5;
const PROPERTY_REVEAL_ORDER = "--reveal-order";
const SELECTOR_SLOT = ".reveal-items";
const STATE_REVEALED = "revealed";
const THRESHOLD = 0.2;

/** The items that came in and haven't been revealed. */
const hidden = new WeakSet<Element>();
/** Every item that came in: an item reveals once. */
const seen = new WeakSet<Element>();

const compareItems = (a: Node, b: Node): number =>
  (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0 ? -1 : 1;

/** Whether enough of the item is in view. One too tall to ever show that share counts at once. */
const isInView = ({ boundingClientRect, intersectionRatio, isIntersecting }: IntersectionObserverEntry): boolean =>
  isIntersecting && (intersectionRatio >= THRESHOLD || boundingClientRect.height * THRESHOLD > innerHeight);

/** The items to reveal for `items`: with their containers, so none plays inside a hidden one. */
const withContainers = (items: Element[]): Set<Element> => {
  const all = new Set<Element>();
  for (const item of items) {
    for (let current: Element | null = item; current; current = current.parentElement) {
      if (hidden.has(current)) all.add(current);
    }
  }
  return all;
};

const observer = new IntersectionObserver(
  (entries) => {
    for (const { target } of entries) if (!target.isConnected) observer.unobserve(target);
    const items = withContainers(entries.filter(isInView).map(({ target }) => target));
    /** Where each element's own items start: with the element itself, when it reveals too. */
    const next = new Map<Element | null, number>();
    for (const item of [...items].sort(compareItems)) {
      const order = next.get(item.parentElement) ?? 0;
      next.set(item.parentElement, order + 1);
      next.set(item, order);
      hidden.delete(item);
      observer.unobserve(item);
      (item as HTMLElement).style.setProperty(PROPERTY_REVEAL_ORDER, String(Math.min(order, ORDER_MAX)));
      item.setAttribute(ATTRIBUTE_REVEAL, STATE_REVEALED);
    }
  },
  { threshold: [0, THRESHOLD] },
);

/** Reveal the items of the `.reveal-items` slots in `root` once they are in view. */
export const revealItems = (root: ShadowRoot) => {
  for (const slot of root.querySelectorAll<HTMLSlotElement>(SELECTOR_SLOT)) {
    slot.addEventListener("slotchange", () => {
      for (const item of slot.assignedElements()) {
        if (seen.has(item)) continue;
        seen.add(item);
        hidden.add(item);
        observer.observe(item);
      }
    });
  }
};
