import { afterEach, describe, expect, it, vi } from "vitest";
import "../src/define.js";
import { formNameOf } from "../src/index.js";
import { library } from "./elements.js";

const PROGRAM = 'root = Stack([t])\nt = Text("Hello")\n';

let element: HTMLElementTagNameMap["openui-renderer"];

const mount = () => {
  element = document.createElement("openui-renderer");
  document.body.append(element);
  return element;
};

afterEach(() => element?.remove());

describe("<openui-renderer>", () => {
  it("renders into its light DOM once library and response are set", async () => {
    mount();
    element.library = library;
    element.response = PROGRAM;
    await element.settled();
    expect(element.querySelector("test-stack > test-text")?.textContent).toBe("Hello");
  });

  it("renders when it is connected after its properties were set", async () => {
    element = document.createElement("openui-renderer");
    element.library = library;
    element.response = PROGRAM;
    document.body.append(element);
    await element.settled();
    expect(element.querySelector("test-text")?.textContent).toBe("Hello");
  });

  it("reflects streaming to an attribute, and the attribute to the handle", async () => {
    mount();
    element.library = library;
    element.response = PROGRAM;
    element.streaming = true;
    await element.settled();
    expect(element.hasAttribute("streaming")).toBe(true);
    expect(element.handle?.isStreaming).toBe(true);

    element.removeAttribute("streaming");
    await element.settled();
    expect(element.streaming).toBe(false);
    expect(element.handle?.isStreaming).toBe(false);
  });

  it("dispatches the runtime's callbacks as bubbling events", async () => {
    const parseResults: unknown[] = [];
    document.body.addEventListener("openui-parse-result", (event) => parseResults.push((event as CustomEvent).detail));
    mount();
    element.library = library;
    element.response = PROGRAM;
    await element.settled();
    expect(parseResults.length).toBeGreaterThan(0);
  });

  it("logs errors no listener cancels, and not the ones a listener cancels", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    mount();
    element.library = library;
    element.response = 'root = Stack([t])\nt = Text("a", "extra")\n';
    await element.settled();
    await Promise.resolve();
    expect(log).toHaveBeenCalled();

    log.mockClear();
    let canceled = 0;
    element.addEventListener("openui-error", (event) => {
      if ((event as CustomEvent<unknown[]>).detail.length === 0) return;
      event.preventDefault();
      canceled++;
    });
    element.response = 'root = Stack([u])\nu = Text("b", "extra")\n';
    await element.settled();
    await Promise.resolve();
    expect(canceled).toBeGreaterThan(0);
    expect(log).not.toHaveBeenCalled();
    log.mockRestore();
  });

  it("keeps its message when it is moved, and removes it when it is removed", async () => {
    mount();
    element.library = library;
    element.response = PROGRAM;
    await element.settled();
    const text = element.querySelector("test-text");

    const other = document.createElement("section");
    document.body.append(other);
    other.append(element);
    await Promise.resolve();
    expect(element.querySelector("test-text")).toBe(text);

    element.remove();
    await Promise.resolve();
    expect(element.querySelector("test-text")).toBeNull();
    other.remove();
  });
});

describe("formNameOf", () => {
  it("finds the nearest formName up the tree, across a shadow root", () => {
    const form = document.createElement("div") as HTMLDivElement & { formName?: string };
    form.formName = "signup";
    const host = document.createElement("div");
    const field = document.createElement("input");
    host.attachShadow({ mode: "open" }).append(field);
    form.append(host);
    document.body.append(form);

    expect(formNameOf(field)).toBe("signup");
    expect(formNameOf(form)).toBeUndefined();
    form.remove();
  });
});
