import type { z } from "zod/v4";
import type { TableSchema } from "../definitions.js";
import { ExampleElement, setOptionalText } from "./base.js";

const CLASS_TABLE_CELL = "table__cell";
const CLASS_TABLE_CELL_HEAD = "table__cell--head";
const CLASS_TABLE_CELL_NUMBER = "table__cell--number";

/** A data table in a horizontal scroller; number cells align to the end. */
export class UiTable extends ExampleElement<z.infer<typeof TableSchema>> {
  #body = this.query<HTMLTableSectionElement>("tbody");
  #caption = this.query<HTMLElement>("caption");
  #headRow = this.query<HTMLTableRowElement>("thead tr");

  constructor() {
    super(`
      <div class="table">
        <table class="table__table">
          <caption class="table__caption" hidden></caption>
          <thead><tr></tr></thead>
          <tbody></tbody>
        </table>
      </div>
    `);
  }

  protected update() {
    setOptionalText(this.#caption, this.props.caption);
    const headers = (this.props.columns ?? []).map((column) => {
      const th = document.createElement("th");
      th.className = `${CLASS_TABLE_CELL} ${CLASS_TABLE_CELL_HEAD}`;
      th.scope = "col";
      th.textContent = column;
      return th;
    });
    this.#headRow.replaceChildren(...headers);
    const rows = (this.props.rows ?? []).map((cells) => {
      const tr = document.createElement("tr");
      for (const cell of cells ?? []) {
        const td = document.createElement("td");
        td.className = typeof cell === "number" ? `${CLASS_TABLE_CELL} ${CLASS_TABLE_CELL_NUMBER}` : CLASS_TABLE_CELL;
        td.textContent = String(cell ?? "");
        tr.append(td);
      }
      return tr;
    });
    this.#body.replaceChildren(...rows);
  }
}
