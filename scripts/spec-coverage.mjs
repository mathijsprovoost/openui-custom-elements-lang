/**
 * Runs the OpenUI 1.0 conformance suites and writes their results into the README's coverage
 * table, so the table always says what the tests said:
 *
 *   npm run spec-coverage
 *
 * A failing case counts as not passed in the table, and makes the script exit with an error.
 */
import { spawnSync } from "node:child_process";
import console from "node:console";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import process from "node:process";

const MARKER_END = "<!-- spec-coverage:end -->";
const MARKER_START = "<!-- spec-coverage:start -->";
const NONE = "n/a";
const ROOT = path.resolve(import.meta.dirname, "..");
const README = path.join(ROOT, "README.md");

/** The table's columns: the level each runner reports, and its heading. */
const LEVELS = [
  { heading: "Parse and evaluate", key: "parse" },
  { heading: "Render", key: "render" },
  { heading: "Interactions", key: "interactions" },
];

/** Every case's results by level, from both runners. */
const runSuites = () => {
  const folder = mkdtempSync(path.join(os.tmpdir(), "openui-coverage-"));
  const programsFile = path.join(folder, "programs.json");
  const interactionsFile = path.join(folder, "interactions.json");
  try {
    const { status } = spawnSync("npx", ["vitest", "run", "test/conformance"], {
      cwd: ROOT,
      env: {
        ...process.env,
        OPENUI_CONFORMANCE_REPORT: programsFile,
        OPENUI_CONFORMANCE_REPORT_INTERACTIONS: interactionsFile,
      },
      stdio: "inherit",
    });
    if (!existsSync(programsFile) || !existsSync(interactionsFile)) throw new Error("The suites wrote no report");
    const { programs } = JSON.parse(readFileSync(programsFile, "utf8"));
    const { interactions } = JSON.parse(readFileSync(interactionsFile, "utf8"));
    const names = [...new Set([...Object.keys(programs), ...Object.keys(interactions)])].sort();
    return { cases: names.map((name) => ({ ...programs[name], ...interactions[name], name })), status };
  } finally {
    rmSync(folder, { force: true, recursive: true });
  }
};

/** "passed/total" of the cases that have this level. */
const score = (cases, key) => {
  const results = cases.map((testCase) => testCase[key]).filter((result) => result !== undefined);
  if (results.length === 0) return NONE;
  return `${results.filter((result) => result === "pass").length}/${results.length}`;
};

const tableOf = (cases) => {
  const row = (label, rowCases, wrap = (text) => text) =>
    `| ${[label, ...LEVELS.map(({ key }) => score(rowCases, key))].map(wrap).join(" | ")} |`;
  const areas = [...new Set(cases.map(({ name }) => name.split("/")[0]))];
  return [
    `| Area | ${LEVELS.map(({ heading }) => heading).join(" | ")} |`,
    `| --- |${" ---: |".repeat(LEVELS.length)}`,
    ...areas.map((area) =>
      row(
        area,
        cases.filter(({ name }) => name.startsWith(`${area}/`)),
      ),
    ),
    row("Total", cases, (text) => `**${text}**`),
  ].join("\n");
};

const { cases, status } = runSuites();
const readme = readFileSync(README, "utf8");
const start = readme.indexOf(MARKER_START);
const end = readme.indexOf(MARKER_END);
if (start < 0 || end < start) throw new Error(`README.md needs ${MARKER_START} and ${MARKER_END}`);
const table = tableOf(cases);
writeFileSync(README, `${readme.slice(0, start + MARKER_START.length)}\n\n${table}\n\n${readme.slice(end)}`);
console.log(`\n${table}`);
process.exitCode = status ?? 1;
