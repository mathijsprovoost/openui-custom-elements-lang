import type { z } from "zod/v4";
import type { TableSchema } from "../definitions.js";
import { ExampleElement, setOptionalText } from "./base.js";
import { watchScrolling } from "./scrolling.js";

const CLASS_TABLE_CELL = "table__cell";
const CLASS_TABLE_CELL_HEAD = "table__cell--head";
const CLASS_TABLE_CELL_NUMBER = "table__cell--number";
const DEFAULT_NAME = "Table";

/** Nothing, or only signs: an empty cell, a dash, or the start of a number that is streaming in. */
const PATTERN_BLANK = /^[^\p{L}\d]*$/u;

/**
 * A number written as text: "4,210", "~5,300", "+34.9%", "$48.2k". It can end in a separator, as it
 * does halfway through streaming in. Dates and ranges don't match.
 */
const PATTERN_NUMBER =
  /^[~≈]?\s*[+\-−]?\s*[$€£¥]?\s*[+\-−]?(?:\d{1,3}(?:[.,\s]\d{3})*|\d+)(?:[.,]\d*)?\s*(?:%|[$€£¥]|[kmb])?$/i;

type Rows = z.infer<typeof TableSchema>["rows"];

/**
 * Whether column `i` holds numbers, which align to the end. Never the first column: it names the
 * rows, even when it numbers them. A row that is still streaming in can lack the cell.
 */
const isNumberColumn = (rows: Rows, i: number): boolean => {
  if (i === 0) return false;
  const cells = rows.map((row) => String(row?.[i] ?? "").trim()).filter((cell) => !PATTERN_BLANK.test(cell));
  return cells.length > 0 && cells.every((cell) => PATTERN_NUMBER.test(cell));
};

/** A data table in a horizontal scroller; columns of numbers align to the end, with their header. */
export class UiTable extends ExampleElement<z.infer<typeof TableSchema>> {
  #body = this.query<HTMLTableSectionElement>("tbody");
  #caption = this.query<HTMLElement>("caption");
  #headRow = this.query<HTMLTableRowElement>("thead tr");
  #scroller = this.query<HTMLElement>(".table");
  #scrolling?: ReturnType<typeof watchScrolling>;
  #table = this.query<HTMLTableElement>("table");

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

  connectedCallback() {
    super.connectedCallback();
    this.#scrolling = watchScrolling(this.#scroller, [this.#table], () => this.props.caption || DEFAULT_NAME);
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    this.#scrolling?.stop();
  }

  protected update() {
    setOptionalText(this.#caption, this.props.caption);
    const rows = this.props.rows ?? [];
    const columns = this.props.columns ?? [];
    const isNumber = columns.map((_, i) => isNumberColumn(rows, i));
    const headers = columns.map((column, i) => {
      const th = document.createElement("th");
      th.className = `${CLASS_TABLE_CELL} ${CLASS_TABLE_CELL_HEAD}`;
      th.classList.toggle(CLASS_TABLE_CELL_NUMBER, isNumber[i]);
      th.scope = "col";
      th.textContent = column;
      return th;
    });
    this.#headRow.replaceChildren(...headers);
    const bodyRows = rows.map((cells) => {
      const tr = document.createElement("tr");
      for (const [i, cell] of (cells ?? []).entries()) {
        const td = document.createElement("td");
        td.className = CLASS_TABLE_CELL;
        td.classList.toggle(CLASS_TABLE_CELL_NUMBER, isNumber[i] ?? false);
        td.textContent = String(cell ?? "");
        tr.append(td);
      }
      return tr;
    });
    this.#body.replaceChildren(...bodyRows);
  }
}
