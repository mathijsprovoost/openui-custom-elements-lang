import { autoClose, isElementNode, parseExpression, split, tokenize } from "@openuidev/lang-core";
import type { z } from "zod/v4";
import type { RowSchema } from "../definitions.js";
import { ExampleElement } from "./base.js";

/** How many items the statement `id = Row([…])` lists, those that haven't streamed in included. */
const countListed = (response: string, id: string): number => {
  const statements = split(tokenize(autoClose(response).text));
  const statement = statements.filter((candidate) => candidate.id === id).at(-1);
  if (!statement) return 0;
  const row = parseExpression(statement.tokens);
  const children = row.k === "Comp" ? row.args[0] : undefined;
  return children?.k === "Arr" ? children.els.length : 0;
};

/**
 * Horizontal layout that wraps. Cards and stats share its width, so while the reply streams in, an
 * invisible placeholder keeps the place of each one that is still to come: without it, every next
 * one would resize those before it. `props` only has the ones that have arrived, so the number
 * comes from the program. A row written inside another component has no statement of its own, and
 * gets no placeholders.
 */
export class UiRow extends ExampleElement<z.infer<typeof RowSchema>> {
  #row = this.query<HTMLElement>(".row");

  constructor() {
    super('<div class="row"><slot class="reveal-items"></slot></div>');
  }

  protected update() {
    const items = (this.props.children ?? []) as unknown[];
    const types = new Set(items.filter(isElementNode).map(({ typeName }) => typeName));
    const type = ["Card", "Stat"].find((name) => types.has(name));
    // Buttons keep their own width, so they need none
    const missing = type && this.openui?.isStreaming ? this.#countListed() - items.length : 0;
    const placeholders = Array.from({ length: Math.max(0, missing) }, () => {
      const placeholder = document.createElement("div");
      placeholder.className = `row__placeholder row__placeholder--${type?.toLowerCase()}`;
      return placeholder;
    });
    for (const old of this.#row.querySelectorAll(".row__placeholder")) old.remove();
    this.#row.append(...placeholders);
  }

  #countListed(): number {
    const response = this.closest("openui-renderer")?.response;
    return response && this.statementId ? countListed(response, this.statementId) : 0;
  }
}
