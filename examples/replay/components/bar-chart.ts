import type { z } from "zod/v4";
import type { BarChartSchema } from "../definitions.js";
import { ExampleElement, setOptionalText } from "./base.js";

type Series = z.infer<typeof BarChartSchema>["series"];

/** Colors in `bar-chart.css`: teal, hatched pink, gray. A fourth series starts over. */
const FILL_COUNT = 3;

const TEXT_NO_VALUE = "No data";

const NUMBER_FORMAT = new Intl.NumberFormat("en-US", { maximumFractionDigits: 4 });

/** The sign comes before the prefix: "-$5". */
const formatValue = (value: number, prefix = "", suffix = ""): string =>
  `${value < 0 ? "-" : ""}${prefix}${NUMBER_FORMAT.format(Math.abs(value))}${suffix}`;

const isNumber = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);

const percentage = (part: number, whole: number): string => `${whole === 0 ? 0 : (part / whole) * 100}%`;

const createElement = (tag: string, className: string): HTMLElement => {
  const element = document.createElement(tag);
  element.className = className;
  return element;
};

/** Add or remove children until there are `count`. The others stay, so their bars can grow. */
const syncChildren = (parent: HTMLElement, count: number, create: () => HTMLElement): HTMLElement[] => {
  while (parent.children.length > count) parent.lastElementChild?.remove();
  while (parent.children.length < count) parent.append(create());
  return [...parent.children] as HTMLElement[];
};

const createMeasure = (): HTMLElement => {
  const measure = createElement("div", "bar-chart__measure");
  const plot = createElement("div", "bar-chart__plot");
  plot.ariaHidden = "true";
  plot.append(createElement("div", "bar-chart__bar"));
  const value = createElement("div", "bar-chart__value");
  value.append(createElement("span", "bar-chart__series-name"), createElement("span", "bar-chart__number"));
  measure.append(plot, value);
  return measure;
};

const createRow = (): HTMLElement => {
  const row = createElement("li", "bar-chart__row");
  row.append(createElement("div", "bar-chart__label"), createElement("div", "bar-chart__measures"));
  return row;
};

const createLegendItem = (): HTMLElement => {
  const item = createElement("li", "bar-chart__legend-item");
  item.append(createElement("span", "bar-chart__swatch"), createElement("span", "bar-chart__legend-name"));
  return item;
};

/**
 * Horizontal bars, one group per label and one bar per series, each with its value as text. All
 * share one scale that includes zero, so a negative bar runs the other way. While the reply streams
 * in, the labels come first and the bars follow: the scale then changes with every larger value. A
 * second series is unknown until it arrives, so no space can be kept for it: the chart grows smoothly.
 */
export class UiBarChart extends ExampleElement<z.infer<typeof BarChartSchema>> {
  #figure = this.query<HTMLElement>(".bar-chart");
  #legend = this.query<HTMLElement>(".bar-chart__legend");
  #rows = this.query<HTMLElement>(".bar-chart__rows");
  #title = this.query<HTMLElement>(".bar-chart__title");

  constructor() {
    super(`
      <figure class="bar-chart">
        <figcaption class="bar-chart__title" hidden></figcaption>
        <ul class="bar-chart__legend" aria-hidden="true" hidden></ul>
        <ul class="bar-chart__rows" role="list"></ul>
      </figure>
    `);
  }

  protected update() {
    const labels = this.props.labels ?? [];
    const series = (this.props.series ?? []).filter(Boolean);
    setOptionalText(this.#title, this.props.title);
    // Without a title, the series name the chart for a screen reader
    const names = series.map((one) => one.name).filter(Boolean);
    this.#figure.ariaLabel = this.props.title || names.length === 0 ? null : names.join(", ");
    this.#figure.classList.toggle("bar-chart--streaming", this.openui?.isStreaming ?? false);
    this.#updateLegend(series);

    const values = series.flatMap((one) => one.values ?? []).filter(isNumber);
    const min = Math.min(0, ...values);
    const range = Math.max(0, ...values) - min;
    this.#rows.style.setProperty("--zero", percentage(-min, range));

    const rowCount = Math.max(labels.length, ...series.map((one) => one.values?.length ?? 0));
    for (const [i, row] of syncChildren(this.#rows, rowCount, createRow).entries()) {
      const [label, measures] = row.children as unknown as [HTMLElement, HTMLElement];
      label.textContent = labels[i] ?? "";
      // One empty measure before the first series arrives keeps the row's height
      const items = syncChildren(measures, Math.max(1, series.length), createMeasure);
      for (const [j, measure] of items.entries()) {
        this.#updateMeasure(measure, { fill: j % FILL_COUNT, min, range, series, value: series[j]?.values?.[i] }, j);
      }
    }
  }

  #updateLegend(series: Series) {
    // A single series needs no legend: the title or the card names it
    this.#legend.hidden = series.length < 2;
    const items = syncChildren(this.#legend, this.#legend.hidden ? 0 : series.length, createLegendItem);
    for (const [i, item] of items.entries()) {
      const [swatch, name] = item.children as unknown as [HTMLElement, HTMLElement];
      swatch.dataset.fill = String(i % FILL_COUNT);
      name.textContent = series[i]?.name ?? "";
    }
  }

  #updateMeasure(
    measure: HTMLElement,
    { fill, min, range, series, value }: { fill: number; min: number; range: number; series: Series; value: unknown },
    index: number,
  ) {
    const bar = measure.querySelector<HTMLElement>(".bar-chart__bar");
    const name = measure.querySelector<HTMLElement>(".bar-chart__series-name");
    const number = measure.querySelector<HTMLElement>(".bar-chart__number");
    if (!bar || !name || !number) return;

    const amount = isNumber(value) ? value : 0;
    bar.dataset.fill = String(fill);
    bar.classList.toggle("bar-chart__bar--empty", amount === 0);
    bar.classList.toggle("bar-chart__bar--negative", amount < 0);
    bar.style.insetInlineStart = percentage(Math.min(0, amount) - min, range);
    bar.style.inlineSize = percentage(Math.abs(amount), range);

    // The legend shows which bar is which; a screen reader hears it with each value
    name.textContent = series.length > 1 && series[index]?.name ? `${series[index].name}: ` : "";
    const isPending = this.openui?.isStreaming ?? false;
    const missing = isPending || series.length === 0 ? "" : TEXT_NO_VALUE;
    number.textContent = isNumber(value) ? formatValue(value, this.props.prefix, this.props.suffix) : missing;
  }
}
