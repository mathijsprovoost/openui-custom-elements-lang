/**
 * The replay example's form: what its primary button does when fields have errors, and
 * a button that resets the values. And a field that a select's value reveals.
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

const draw = async (program = PROGRAM) => {
  const renderer = document.createElement("openui-renderer");
  renderer.library = library;
  renderer.response = program;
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

describe("a button that resets the form's variables", () => {
  const RESET_PROGRAM = `root = Stack([form])
$email = ""
$size = ""
form = Form("signup", [name, size], [send, clear])
name = Input("email", "Email", "", "email", {required: true, email: true}, $email)
size = Select("size", "Size", ["S", "M"], "Pick one", {required: true}, $size)
send = Button("Send", @ToAssistant("Send"), "primary")
clear = Button("Clear", Action([@Reset($email, $size)]), "outline")`;

  it("clears the values, the fields' errors and the error summary", async () => {
    const { actions, links, press, settled, summary, type, within } = await draw(RESET_PROGRAM);
    const errors = () => ["ui-input", "ui-select"].map((tag) => within(tag).querySelector(".error-message")?.textContent);
    type(0, "not an email");
    await settled();
    press(0);
    expect(links()).toHaveLength(2);
    expect(errors().every(Boolean)).toBe(true);

    press(1);
    await expect.poll(errors).toEqual(["", ""]);
    expect(within("ui-input").querySelector("input")?.value).toBe("");
    expect(summary?.childNodes).toHaveLength(0);
    expect(actions).toEqual([]);
  });
});

describe("a field that a select reveals", () => {
  const REVEAL_PROGRAM = `root = Stack([form])
$size = ""
$count = ""
form = Form("signup", [size, $size == "Other..." ? count : null, name], [send])
size = Select("size", "Size", ["S", "Other..."], "Pick one", {}, $size)
count = Input("count", "Count", "", "number", {required: true, numeric: true, min: 1}, $count)
name = Input("name", "Name")
send = Button("Send", @ToAssistant("Send"), "primary")`;

  const drawReveal = async () => {
    const drawn = await draw(REVEAL_PROGRAM);
    const select = drawn.within("ui-select").querySelector("select");
    if (!select) throw new Error("No select");
    const pick = async (value: string) => {
      select.value = value;
      select.dispatchEvent(new Event("change"));
      await drawn.settled();
    };
    return { ...drawn, pick, select };
  };

  it("takes the focus, and only then", async () => {
    const { pick, select, within } = await drawReveal();
    select.focus();
    await pick("S");
    await new Promise((resolve) => setTimeout(resolve));
    expect(within("ui-select").activeElement).toBe(select);

    await pick("Other...");
    const count = within("ui-input");
    await expect.poll(() => count.activeElement).toBe(count.querySelector("input"));
  });

  it("is required while it is shown, and comes back without its error", async () => {
    const { actions, links, pick, press, within } = await drawReveal();
    await pick("Other...");
    press(0);
    expect(textOf(links())).toEqual(["Count"]);
    expect(actions).toEqual([]);

    await pick("S");
    await pick("Other...");
    expect(within("ui-input").querySelector(".error-message")?.textContent).toBe("");

    await pick("S");
    press(0);
    await expect.poll(() => actions.length).toBe(1);
  });
});

describe("a field that is left by pressing the mouse button", () => {
  const point = (type: string, target: Element) => target.dispatchEvent(new Event(type, { bubbles: true }));
  const errorOf = (root: ShadowRoot) => root.querySelector(".error-message")?.textContent;

  it("shows no error during a click on the form's button, which then checks every field", async () => {
    const { links, press, within } = await draw();
    const button = within("ui-button").host;
    point("pointerdown", button);
    within("ui-input", 2).querySelector("input")?.dispatchEvent(new Event("blur"));
    expect(errorOf(within("ui-input", 2))).toBe("");
    point("pointerup", button);
    press(0);
    expect(textOf(links())).toEqual(["Name", "Topics", "Email"]);
  });

  it("shows its error after the release anywhere else", async () => {
    const { within } = await draw();
    point("pointerdown", document.body);
    within("ui-input", 2).querySelector("input")?.dispatchEvent(new Event("blur"));
    expect(errorOf(within("ui-input", 2))).toBe("");
    point("pointerup", document.body);
    await expect.poll(() => errorOf(within("ui-input", 2))).not.toBe("");
  });

  it("shows its error at once when it is left with the keyboard", async () => {
    const { within } = await draw();
    within("ui-input", 2).querySelector("input")?.dispatchEvent(new Event("blur"));
    expect(errorOf(within("ui-input", 2))).not.toBe("");
  });
});
