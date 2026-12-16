/**
 * Announces what a visitor does on the page, as an event on the document, so a script that the host
 * adds can follow along. The page itself doesn't listen. It never carries text from a program or a
 * reply: a visitor can paste their own.
 */
const EVENT_NAME = "visitor-action";

export type VisitorAction =
  | { name: "example" | "follow-up" | "play" | "restart" }
  /** The choice in the theme switch: light, dark or auto. */
  | { name: "theme"; value: string };

export const announce = (action: VisitorAction) => {
  document.dispatchEvent(new CustomEvent<VisitorAction>(EVENT_NAME, { detail: action }));
};
