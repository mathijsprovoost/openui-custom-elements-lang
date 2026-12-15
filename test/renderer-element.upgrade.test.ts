// In its own file: the element must not be defined yet when the test starts.
import { expect, it } from "vitest";
import { library } from "./elements.js";

it("takes the properties set before <openui-renderer> was defined", async () => {
  const element = document.createElement("openui-renderer");
  document.body.append(element);
  element.library = library;
  element.response = 'root = Stack([t])\nt = Text("Early")\n';
  element.streaming = true;

  await import("../src/define.js");
  await element.settled();
  expect(element.querySelector("test-text")?.textContent).toBe("Early");
  expect(element.hasAttribute("streaming")).toBe(true);

  element.response = 'root = Stack([t])\nt = Text("Later")\n';
  await element.settled();
  expect(element.querySelector("test-text")?.textContent).toBe("Later");
  element.remove();
});
