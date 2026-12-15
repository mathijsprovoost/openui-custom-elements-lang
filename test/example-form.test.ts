/**
 * The replay example's form: what its primary button does when fields have errors.
 */
import type { ActionEvent } from "openui-custom-elements-lang";
import "openui-custom-elements-lang/define";
import { afterEach, describe, expect, it } from "vitest";
import "../examples/replay/components/index.js";
import { library } from "../examples/replay/library.js";

// The fields' statements come in another order than the form draws them in
const PROGRAM = `root = Stack([form])
form = Form("signup", [name, topics, nickname, email], [send, later])
email = Input("email", "Email", "", "email", {required: true, email: true})
topics = CheckBoxGroup("topics", "Topics", [news, events], {required: true})
news = CheckBoxItem("News", "", "news")
events = CheckBoxItem("Events", "", "events")
nickname = Input("nickname", "Nickname")
name = Input("name", "Name", "", "text", {required: true})
send = Button("Send", @ToAssistant("Send"), "primary")
later = Button("Later", @ToAssistant("Later"), "outline")`;

const draw = async () => {
  const renderer = document.createElement("openui-renderer");
  renderer.library = library;
  renderer.response = PROGRAM;
  const actions: ActionEvent[] = [];
  renderer.addEventListener("openui-action", (event) => {
    actions.push((event as CustomEvent<ActionEvent>).detail);
  });
  document.body.append(renderer);
  await renderer.settled();

  const within = (tag: string, nth = 0): ShadowRoot => {
    const root = renderer.querySelectorAll(tag)[nth]?.shadowRoot;
    if (!root) throw new Error(`No ${tag} ${nth}`);
    return root;
  };
  const form = within("ui-form");
  return {
    actions,
    form,
    links: () => [...form.querySelectorAll<HTMLAnchorElement>(".error-summary a")],
    press: (nth: number) => within("ui-button", nth).querySelector("button")?.click(),
    settled: () => renderer.settled(),
    summary: form.querySelector(".error-summary"),
    type: (nth: number, value: string) => {
      const input = within("ui-input", nth).querySelector("input");
      if (!input) throw new Error(`No input ${nth}`);
      input.value = value;
      input.dispatchEvent(new Event("input"));
    },
    within,
  };
};

const textOf = (elements: Element[]) => elements.map((element) => element.textContent);

afterEach(() => {
  document.body.replaceChildren();
});

describe("the error summary", () => {
  it("is empty until the form is sent, and a button that doesn't validate leaves it so", async () => {
    const { actions, press, summary } = await draw();
    expect(summary?.childNodes).toHaveLength(0);
    press(1);
    await expect.poll(() => actions.length).toBe(1);
    expect(summary?.childNodes).toHaveLength(0);
  });

  it("links to the fields with an error in the order they are drawn, and takes the focus", async () => {
    const { actions, form, links, press, summary } = await draw();
    press(0);
    expect(textOf(links())).toEqual(["Name", "Topics", "Email"]);
    expect(form.activeElement).toBe(summary);
    expect(actions).toEqual([]);
  });

  it("focuses a field's control, or a group's first option, when its link is clicked", async () => {
    const { links, press, within } = await draw();
    press(0);
    links()[2]?.click();
    expect(within("ui-input", 2).activeElement).toBe(within("ui-input", 2).querySelector("input"));
    links()[1]?.click();
    expect(within("ui-checkbox-group").activeElement).toBe(within("ui-checkbox-group").querySelector("input"));
  });

  it("stays while the fields are corrected, and follows them when the form is sent again", async () => {
    const { actions, links, press, settled, summary, type, within } = await draw();
    press(0);
    type(0, "Ada");
    await settled();
    expect(textOf(links())).toEqual(["Name", "Topics", "Email"]);
    press(0);
    expect(textOf(links())).toEqual(["Topics", "Email"]);

    within("ui-checkbox-group").querySelector("input")?.click();
    type(2, "ada@example.com");
    await settled();
    press(0);
    expect(summary?.childNodes).toHaveLength(0);
    await expect.poll(() => actions.length).toBe(1);
  });
});
