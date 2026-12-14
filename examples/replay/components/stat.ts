import type { z } from "zod/v4";
import type { StatSchema } from "../definitions.js";
import { ExampleElement } from "./base.js";
import { ICONS } from "./icons.js";

type Trend = NonNullable<z.infer<typeof StatSchema>["trend"]>;

const DEFAULT_TREND: Trend = "neutral";

const TREND_ICONS: Record<Trend, string> = {
  down: ICONS.trendDown,
  neutral: ICONS.minus,
  up: ICONS.trendUp,
};

/** A KPI tile: a label, a value cut off with an ellipsis, and an optional change with its trend. */
export class UiStat extends ExampleElement<z.infer<typeof StatSchema>> {
  #change = this.query<HTMLElement>(".stat__change");
  #changeText = this.query<HTMLElement>(".stat__change-text");
  #label = this.query<HTMLElement>(".stat__label");
  #trend: Trend | null = null;
  #trendIcon = this.query<HTMLElement>(".stat__trend-icon");
  #value = this.query<HTMLElement>(".stat__value");

  constructor() {
    super(`
      <div class="stat">
        <span class="stat__label"></span>
        <span class="stat__value text-ellipsis"></span>
        <span class="stat__change" hidden>
          <span class="stat__trend-icon icon" aria-hidden="true"></span>
          <span class="stat__change-text"></span>
        </span>
      </div>
    `);
  }

  protected update() {
    const { change, label, trend, value } = this.props;
    this.#label.textContent = label ?? "";
    this.#value.textContent = value ?? "";
    // The value is cut off when it doesn't fit: the full value shows on hover
    this.#value.title = value ?? "";
    this.#change.hidden = !change;
    this.#changeText.textContent = change ?? "";
    const nextTrend = trend && trend in TREND_ICONS ? trend : DEFAULT_TREND;
    if (nextTrend === this.#trend) return;
    this.#trend = nextTrend;
    this.#change.className = `stat__change stat__change--${nextTrend}`;
    this.#trendIcon.innerHTML = TREND_ICONS[nextTrend];
  }
}
