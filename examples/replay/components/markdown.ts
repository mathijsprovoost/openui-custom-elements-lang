/**
 * Markdown for TextContent and Callout, as OpenUI's Vue example renders it (marked, then
 * DOMPurify). Model output is untrusted, so the HTML is sanitized before it reaches the DOM.
 */
import DOMPurify from "dompurify";
import { marked } from "marked";

const ABSOLUTE_URL = /^https?:\/\//i;

/** The portfolio's link treatment for stored HTML, as its `renderProse` applies it. */
const PROSE_LINK_CLASSES = "text-link text-hover-underline";

// Links get the prose classes, and a link to another site opens in a new tab without a referrer
DOMPurify.addHook("afterSanitizeAttributes", (node) => {
  if (node.localName !== "a") return;
  node.setAttribute("class", PROSE_LINK_CLASSES);
  if (!ABSOLUTE_URL.test(node.getAttribute("href") ?? "")) return;
  node.setAttribute("target", "_blank");
  node.setAttribute("rel", "noreferrer");
});

export const renderMarkdown = (text: string): string =>
  DOMPurify.sanitize(marked.parse(text, { async: false, breaks: true, gfm: true }), { ADD_ATTR: ["target"] });

export const renderInlineMarkdown = (text: string): string =>
  DOMPurify.sanitize(marked.parseInline(text, { async: false, gfm: true }), { ADD_ATTR: ["target"] });
