/// <reference types="node" />
/**
 * The OpenUI 1.0 conformance fixtures' program cases (fixtures/1.0/README.md), at two levels:
 *
 * - "parse": lang-core's own runner, ported unchanged. It checks the parser and evaluator this
 *   package depends on: root, errors, unresolved, orphans, incomplete, state, statements.
 * - "render": the same program drawn by this renderer (streaming cases chunk by chunk), and the
 *   drawn DOM read back into the README's summary form: each element's component and props, with
 *   slot props read from the elements and text in its slots, in order. It must equal the case's
 *   expected root.
 *
 * Results go to OPENUI_CONFORMANCE_REPORT (a JSON file) when it is set, for the README's table.
 */
import fs from "node:fs";
import { isDeepStrictEqual } from "node:util";
import {
  createParser,
  createStore,
  createStreamingParser,
  evaluate,
  evaluateRoot,
  isElementNode,
  jsonToOpenUI,
  mergeStatements,
  parseStructuredRules,
  validate,
  type ElementNode,
  type EvaluationContext,
  type OpenUIError,
  type ParseResult,
} from "@openuidev/lang-core";
import { afterAll, describe, expect, it } from "vitest";
import { createRenderer } from "../src/index.js";
import { fixtureDirs, fixtureLibrary, readFixture, spec, tagOf } from "./fixture-library.js";
import { slotPropsOf } from "../src/slots.js";

type Dict = Record<string, unknown>;
type Call = { description?: string; params: { properties?: Dict } };

const schema = spec.schema;
const library = fixtureLibrary;

/** Implementations of library.json's functions for the parse level's evaluation context. */
const FUNCTIONS: Record<string, (args: Dict) => unknown> = {
  Upper: ({ text }) => String(text ?? "").toUpperCase(),
};

const functions = Object.fromEntries(
  Object.entries((schema.functions ?? {}) as Record<string, Call>).map(([name, f]) => [
    name,
    { ...f, fn: FUNCTIONS[name] },
  ]),
);
const actionParams = Object.fromEntries(
  Object.entries(schema.actions ?? {}).map(([name, a]) => [name, Object.keys((a as Call).params.properties ?? {})]),
);
const json = <T>(v: T): T => (v === undefined ? v : JSON.parse(JSON.stringify(v)));
const same = (a: unknown, b: unknown) => isDeepStrictEqual(json(a), json(b));

// ─── Summary (README, "How the tree is summarized"), as upstream ───

type Ev = (ast: unknown) => unknown;

const summarizeAction = (s: Dict, ev: Ev): Dict => {
  switch (s.type) {
    case "continue_conversation":
      return { action: "ToAssistant", args: s.context == null ? [s.message] : [s.message, s.context] };
    case "open_url":
      return { action: "OpenUrl", args: [s.url] };
    case "set":
      return { action: "Set", args: [s.target, ev(s.valueAST) ?? null] };
    case "reset":
      return { action: "Reset", args: s.targets };
    case "run":
      return { action: "Run", args: [s.statementId] };
    default: {
      const params = (s.params as Dict) ?? {};
      const keys = actionParams[s.name as string] ?? Object.keys(params);
      return { action: s.name, args: keys.map((k) => summarize(params[k], ev)) };
    }
  }
};

const summarize = (v: unknown, ev: Ev): unknown => {
  if (v == null || typeof v !== "object") return v ?? null;
  if (Array.isArray(v)) return v.map((x) => summarize(x, ev));
  const o = v as Dict;
  if (o.type === "element") {
    const props = Object.entries(o.props as Dict)
      .map(([k, pv]) => [k, summarize(pv, ev)])
      .filter(([, s]) => s !== null);
    return { type: o.typeName, props: Object.fromEntries(props) };
  }
  if (Array.isArray(o.steps)) return { actions: (o.steps as Dict[]).map((s) => summarizeAction(s, ev)) };
  if (o.__reactive === "assign") return { $binding: o.target };
  return Object.fromEntries(Object.entries(o).map(([k, pv]) => [k, summarize(pv, ev)]));
};

/** The canonical result at stream end, plus the evaluated tree for the roundtrip check. */
const evaluateResult = (result: ParseResult) => {
  const store = createStore();
  store.initialize(result.stateDeclarations ?? {}, {});
  // At stream end no fetch has returned: a query reads its defaults, a mutation is idle.
  const ctx: EvaluationContext = {
    getState: (name) => store.get(name) ?? null,
    resolveRef: (name) => {
      const q = result.queryStatements.find((s) => s.statementId === name);
      if (q) return q.defaultsAST ? evaluate(q.defaultsAST, ctx) : null;
      const m = result.mutationStatements.some((s) => s.statementId === name);
      return m ? { status: "idle", data: null, error: null } : null;
    },
    functions,
    actions: schema.actions,
  } as EvaluationContext;
  const runtimeErrors: OpenUIError[] = [];
  const tree = evaluateRoot(result, { ctx, library, store, errors: runtimeErrors });
  const errorObjects = [
    ...result.meta.errors.map((e) => ({ source: "parser", ...e, path: e.path || undefined })),
    ...runtimeErrors,
  ];
  return {
    tree,
    root: summarize(tree, (ast) => evaluate(ast as never, ctx)),
    errors: errorObjects.map(({ code, statementId }) => ({ code, statementId })),
    errorObjects,
    unresolved: result.meta.unresolved,
    orphans: result.meta.orphaned,
    incomplete: result.meta.incomplete,
    state: json(result.stateDeclarations ?? {}),
  };
};

// ─── Comparison (README, "Comparison"), as upstream ───

const claims = (expected: Dict[], actual: object[]): boolean => {
  const pool = [...actual] as Dict[];
  return [...expected]
    .sort((a, b) => Object.keys(b).length - Object.keys(a).length)
    .every((e) => {
      const i = pool.findIndex((a) => Object.entries(e).every(([k, v]) => same(v, a[k] ?? null)));
      return i !== -1 && pool.splice(i, 1).length === 1;
    });
};

const asSet = (xs: unknown) => (Array.isArray(xs) ? [...new Set(xs)].sort() : xs);
const COMPARE: Record<string, (want: unknown, got: unknown) => boolean> = {
  root: same,
  errors: (w, g) => (w as Dict[]).length === (g as Dict[]).length && claims(w as Dict[], g as Dict[]),
  unresolved: (w, g) => same(asSet(w), asSet(g)),
  orphans: (w, g) => same(asSet(w), asSet(g)),
  incomplete: same,
  state: same,
  statements: same,
  errorObjects: (w, g) => claims(w as Dict[], g as Dict[]),
};
const OPTIONAL = ["state", "statements", "errorObjects"];

const parse = (text: string) => createParser(schema, spec.root).parse(text);

const check = (id: string, expected: Dict, result: ParseResult, statements?: string[]): string[] => {
  const actual: Dict = { ...evaluateResult(result), statements };
  const diffs = Object.entries(COMPARE)
    .filter(([k, ok]) => (k in expected || !OPTIONAL.includes(k)) && !ok(expected[k], actual[k]))
    .map(([k]) => `${k}: expected ${JSON.stringify(expected[k])}, got ${JSON.stringify(actual[k])}`);
  if (id.includes("-roundtrip-") && actual.tree) {
    const text = jsonToOpenUI(actual.tree as ElementNode, library);
    const again = evaluateResult(parse(text)).root;
    if (!same(again, expected.root)) diffs.push(`roundtrip: ${JSON.stringify(text)} parses to ${JSON.stringify(again)}`);
  }
  return diffs;
};

/** The program a case runs: chunks (streaming), the merged program (editing), or input.oui. */
const programOf = (files: Record<string, string>): { chunks: string[]; statements?: string[] } => {
  if (files["chunks.json"]) return { chunks: JSON.parse(files["chunks.json"]) as string[] };
  const patch = files["patch.oui"];
  if (patch === undefined) return { chunks: [files["input.oui"]!] };
  const merged = mergeStatements(files["input.oui"]!, patch);
  const statements = merged.split("\n").flatMap((l) => /^(\$?\w+)\s*=(?!=)/.exec(l)?.[1] ?? []);
  return { chunks: [merged], statements };
};

const runParse = (id: string, files: Record<string, string>): string[] => {
  const expected = JSON.parse(files["expected.json"]!) as Dict;
  const { chunks, statements } = programOf(files);
  if (files["chunks.json"]) {
    const parser = createStreamingParser(schema, spec.root);
    chunks.forEach((chunk, i) => parser.push(chunk, i === chunks.length - 1));
    return [
      ...check(id, expected, parser.getResult(true)).map((d) => `streamed ${d}`),
      ...check(id, expected, parse(chunks.join(""))).map((d) => `batch ${d}`),
    ];
  }
  return check(id, expected, parse(chunks.join("")), statements);
};

const runValidation = (files: Record<string, string>): string[] => {
  const { cases } = JSON.parse(files["validation.json"]!) as {
    cases: { rules: unknown; value: unknown; valid: boolean }[];
  };
  return cases.flatMap(({ rules, value, valid }, i) => {
    const error = validate(value, parseStructuredRules(rules as never));
    if ((error === undefined) === valid) return [];
    return [`case ${i} ${JSON.stringify(rules)} ${JSON.stringify(value)}: got ${JSON.stringify(error)}`];
  });
};

// ─── The render level: the drawn DOM, read back ───

const componentByTag = new Map<string, string>(Object.keys(spec.components).map((name) => [tagOf(name), name]));

type Host = HTMLElement & { props?: Dict };

/** The DOM items an element put in the slot of `prop`, in order: elements and text. */
const slotted = (host: Host, prop: string): (Host | string)[] =>
  [...host.childNodes].flatMap((node): (Host | string)[] => {
    if (node.nodeType === Node.TEXT_NODE) return prop === "children" ? [node.textContent ?? ""] : [];
    if (!(node instanceof HTMLElement)) return [];
    const slot = node.getAttribute("slot");
    if ((slot ?? "children") !== prop) return [];
    return node.localName === "span" && !componentByTag.has(node.localName) ? [node.textContent ?? ""] : [node as Host];
  });

/**
 * One drawn element in the summary form: its component, and its props, where each slot prop is
 * rebuilt in the shape of its value from the DOM items in its slot (an element leaf from the next
 * drawn element, a text leaf from the next text, checked against the value).
 */
const summarizeDrawn = (host: Host, ev: Ev, diffs: string[]): unknown => {
  const type = componentByTag.get(host.localName) ?? host.localName;
  const slots = slotPropsOf(library, type);
  const props = Object.entries(host.props ?? {}).map(([prop, value]) => {
    if (!slots.has(prop)) return [prop, summarize(value, ev)];
    const items = slotted(host, prop);
    let next = 0;
    const rebuild = (v: unknown): unknown => {
      if (Array.isArray(v)) return v.map(rebuild);
      if (isElementNode(v)) {
        if (!library.components[v.typeName]) return summarize(v, ev);
        const item = items[next++];
        if (typeof item !== "object") {
          diffs.push(`${type}.${prop}: no element drawn for ${v.typeName}`);
          return null;
        }
        return summarizeDrawn(item, ev, diffs);
      }
      if (typeof v === "string" || typeof v === "number" || typeof v === "boolean") {
        const item = items[next++];
        if (item !== String(v)) diffs.push(`${type}.${prop}: drew ${JSON.stringify(item)} for ${JSON.stringify(v)}`);
        return v;
      }
      return summarize(v, ev);
    };
    const summary = rebuild(value);
    if (next !== items.length) diffs.push(`${type}.${prop}: ${items.length - next} extra node(s) drawn`);
    return [prop, summary];
  });
  return { type, props: Object.fromEntries(props.filter(([, s]) => s !== null)) };
};

const runRender = async (files: Record<string, string>): Promise<string[]> => {
  const expected = JSON.parse(files["expected.json"]!) as Dict;
  const { chunks } = programOf(files);
  const container = document.createElement("div");
  document.body.append(container);
  const renderer = createRenderer(container, { library, response: "", isStreaming: true }, { onError: () => {} });
  try {
    let text = "";
    for (const chunk of chunks) {
      text += chunk;
      renderer.update({ response: text, isStreaming: true });
      await renderer.settled();
    }
    renderer.update({ response: text, isStreaming: false });
    await renderer.settled();

    const diffs: string[] = [];
    const ctx = renderer.handle.evaluationContext;
    const ev: Ev = (ast) => evaluate(ast as never, ctx);
    const root = [...container.children].find((child) => componentByTag.has(child.localName)) as Host | undefined;
    const drawn = root ? summarizeDrawn(root, ev, diffs) : null;
    if (!same(drawn, expected.root ?? null)) {
      diffs.push(`root: expected ${JSON.stringify(expected.root)}, drew ${JSON.stringify(drawn)}`);
    }
    return diffs;
  } finally {
    renderer.destroy();
    container.remove();
  }
};

// ─── Registration ───

const results: Record<string, { parse: string; render?: string; diffs?: string[] }> = {};

const filesOf = (id: string) =>
  Object.fromEntries(fs.readdirSync(`${import.meta.dirname}/fixtures/1.0/${id}`).map((f) => [f, readFixture(id, f)]));

describe("OpenUI 1.0 conformance fixtures: programs", () => {
  for (const area of fixtureDirs()) {
    for (const name of fixtureDirs(area)) {
      const id = `${area}/${name}`;

      it(`parse: ${id}`, () => {
        const files = filesOf(id);
        const diffs = files["validation.json"] ? runValidation(files) : runParse(id, files);
        results[id] = { ...results[id], parse: diffs.length ? "fail" : "pass" };
        if (diffs.length) {
          results[id]!.diffs = diffs;
          expect.fail(`${id}\n  ${diffs.join("\n  ")}`);
        }
      });

      const files = filesOf(id);
      if (files["validation.json"]) continue;
      it(`render: ${id}`, async () => {
        const diffs = await runRender(files);
        results[id] = { ...results[id], parse: results[id]?.parse ?? "unknown", render: diffs.length ? "fail" : "pass" };
        if (diffs.length) {
          results[id]!.diffs = [...(results[id]!.diffs ?? []), ...diffs];
          expect.fail(`${id}\n  ${diffs.join("\n  ")}`);
        }
      });
    }
  }

  afterAll(() => {
    const report = process.env["OPENUI_CONFORMANCE_REPORT"];
    if (report) fs.writeFileSync(report, `${JSON.stringify({ programs: results }, null, 2)}\n`);
  });
});
