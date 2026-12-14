/**
 * The page's Light, Dark and Auto switch: ported from the portfolio's `js/theme-switcher.js`
 * (commit 16faaf9) without its analytics call, and under a storage key of its own, because the
 * portfolio's `theme` would be shared with any other project served on the same port. The inline
 * script in `index.html` reads the same key before the first paint.
 */
const MEDIA_QUERY_COLOR_SCHEME_DARK = "(prefers-color-scheme: dark)";
const PREFERENCE_AUTO = "auto";
const SELECTOR_RADIO = ".segmented-control__input";
const STORAGE_KEY = "openui-replay-theme";
const TAG_NAME = "theme-switcher";
const THEME_DARK = "dark";
const THEME_LIGHT = "light";

class ThemeSwitcher extends HTMLElement {
  #radios: HTMLInputElement[] = [];
  #systemDark = matchMedia(MEDIA_QUERY_COLOR_SCHEME_DARK);

  connectedCallback() {
    this.#radios = [...this.querySelectorAll<HTMLInputElement>(SELECTOR_RADIO)];
    if (this.#radios.length === 0) return;
    this.#reflectPreference(this.#getPreference());
    this.#applyTheme(this.#getPreference());
    this.addEventListener("change", this.#onChange);
  }

  disconnectedCallback() {
    this.removeEventListener("change", this.#onChange);
    this.#systemDark.removeEventListener("change", this.#onSystemChange);
  }

  /** Only a visitor's choice comes through here, so restoring the stored preference stores nothing. */
  #onChange = (event: Event) => {
    if (event.target instanceof HTMLInputElement) this.#setPreference(event.target.value);
  };

  /** While on Auto, follow the system live; re-resolve without touching the stored preference. */
  #onSystemChange = () => this.#applyTheme(this.#getPreference());

  #applyTheme(preference: string) {
    const isDark = preference === PREFERENCE_AUTO ? this.#systemDark.matches : preference === THEME_DARK;
    document.documentElement.dataset.theme = isDark ? THEME_DARK : THEME_LIGHT;
    // Attach the system listener only while on Auto
    this.#systemDark.removeEventListener("change", this.#onSystemChange);
    if (preference === PREFERENCE_AUTO) this.#systemDark.addEventListener("change", this.#onSystemChange);
  }

  #getPreference(): string {
    return localStorage.getItem(STORAGE_KEY) || PREFERENCE_AUTO;
  }

  #reflectPreference(preference: string) {
    const active = this.#radios.find((radio) => radio.value === preference);
    if (active) active.checked = true;
  }

  #setPreference(preference: string) {
    localStorage.setItem(STORAGE_KEY, preference);
    this.#reflectPreference(preference);
    this.#applyTheme(preference);
  }
}

if (!customElements.get(TAG_NAME)) customElements.define(TAG_NAME, ThemeSwitcher);
