/**
 * Records one model reply for the replay example, with the arrival time of every chunk:
 *
 *   npm run example:record -- dashboard
 *
 * It asks Claude through Claude Code (`claude -p`), on the subscription that is logged in, with
 * the system prompt the example's library writes. The run is isolated so that only that prompt
 * shapes the reply: no tools, no customizations (`--safe-mode`), an empty folder outside the repo,
 * and none of the variables a surrounding Claude Code session or an API key would set.
 *
 * Only a clean reply is saved to `examples/replay/recordings/`. Any other goes to
 * `temp/recordings/` with its problems, and the script stops: it never retries by itself.
 */
import { spawn, spawnSync } from "node:child_process";
import console from "node:console";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { performance } from "node:perf_hooks";
import process from "node:process";
import { createInterface } from "node:readline";
import { createParser } from "@openuidev/lang-core";
import { createServer } from "vite";

const MODEL = "claude-sonnet-5-5";

/** For a reply to a form: see `note` below. */
const NOTE_FORM =
  "The user sent this with the form's button, and every field passed its rules. The values they filled in are not shown here: do not guess them, and do not ask for them again.";

/**
 * The replies to record. The requests describe a need and leave the components to the model. They
 * bring their own made-up numbers and company, so the model has no reason to refuse or to guess.
 *
 * A reply that `follows` another answers one of its buttons: its prompt is the text that button
 * sends, word for word, and the model gets the other request and reply as the conversation so far.
 * A reply to a button of a sample (samples.ts) follows the sample's request.
 *
 * A `note` tells the model what that conversation can't show: a visitor fills in the form with their
 * own values, so a recorded answer must fit any of them, and an app would look up the data a question
 * needs. That data is made up, and adds up to what the earlier reply shows.
 */
const REPLIES = {
  dashboard: {
    prompt:
      "Show me this month's usage for Northwind Notes: how it compares with last month, which teams were busiest, and anything I should look into. This month: 148 active members, 12,160 notes created, 82% of storage used. Last month: 131 members, 10,340 notes, 71% of storage. Notes per team, this month and last: Design 4,210 and 3,120, Product 3,880 and 3,020, Support 2,950 and 2,300, Sales 1,120 and 1,900.",
    title: "Dashboard: this month's usage",
  },
  form: {
    prompt: "I want to move my team at Fernhill Studio to a paid Northwind Notes plan. Ask me what you need to set it up.",
    title: "Form: move to a paid plan",
  },
  "dashboard-forecast": {
    follows: "dashboard",
    prompt: "Forecast next month's Northwind Notes usage if current trends continue",
    title: "Dashboard: forecast next month",
  },
  "dashboard-sales": {
    follows: "dashboard",
    prompt: "What could explain the drop in Sales notes at Northwind Notes, and how can I investigate it?",
    title: "Dashboard: why Sales dropped",
  },
  "dashboard-storage": {
    follows: "dashboard",
    prompt: "Suggest a plan to reduce Northwind Notes storage usage before it fills up",
    title: "Dashboard: storage cleanup plan",
  },
  "demo-submit": {
    follows: "I want to book a demo",
    note: NOTE_FORM,
    prompt: "Book a demo with these details",
    title: "Demo: request it",
  },
  "form-plans": {
    follows: "form",
    prompt: "Compare Northwind Notes plans in a table",
    title: "Form: compare plans",
  },
  "form-pricing": {
    follows: "form",
    prompt: "How is Northwind Notes pricing calculated for a team?",
    title: "Form: explain pricing",
  },
  "form-submit": {
    follows: "form",
    note: NOTE_FORM,
    prompt: "Set up the Northwind Notes paid plan for Fernhill Studio with these details",
    title: "Form: submit the setup request",
  },
  "graphql-avoid": {
    follows: "What is the difference between REST and GraphQL?",
    prompt: "When should I avoid GraphQL?",
    title: "GraphQL: when to avoid it",
  },
  "graphql-query": {
    follows: "What is the difference between REST and GraphQL?",
    prompt: "Show me an example GraphQL query",
    title: "GraphQL: an example query",
  },
  "newsletter-save": {
    follows: "Set up my newsletter",
    note: `${NOTE_FORM} Do not mention that they are missing.`,
    prompt: "Save my newsletter settings",
    title: "Newsletter: save the settings",
  },
  "sales-last-year": {
    follows: "How did sales do last month?",
    note: "The app's data for this request. Same month last year: revenue $41.9k, 1,150 orders, 31 refunds. Weekly revenue that month: W1 $9.2k, W2 $9.9k, W3 $10.6k, W4 $12.2k.",
    prompt: "Compare last month's sales with the same month last year",
    title: "Sales: compare with last year",
  },
  "sales-regions": {
    follows: "How did sales do last month?",
    note: "The app's data for this request. Last month per region: North America $21.7k revenue, 540 orders, 9 refunds. Europe $16.4k, 462 orders, 8 refunds. Asia Pacific $10.1k, 282 orders, 6 refunds.",
    prompt: "Break down last month's sales by region",
    title: "Sales: break down by region",
  },
};

const ROOT = path.resolve(import.meta.dirname, "..");
const DIR_RECORDINGS = path.join(ROOT, "examples/replay/recordings");
const DIR_REJECTED = path.join(ROOT, "temp/recordings");

/** Claude Code's own setting for where the login lives: the one variable the run keeps. */
const ENV_CONFIG_DIR = "CLAUDE_CONFIG_DIR";
const ENV_INHERITED = /^(ANTHROPIC|CLAUDE)/;

/** The example's library in Node: Vite resolves its TypeScript and the package's alias. */
const loadExample = async () => {
  const server = await createServer({
    appType: "custom",
    configFile: path.join(ROOT, "examples/replay/vite.config.ts"),
    logLevel: "error",
    server: { middlewareMode: true, watch: null, ws: false },
  });
  try {
    const { library } = await server.ssrLoadModule("/library.ts");
    const { promptOptions } = await server.ssrLoadModule("/definitions.ts");
    const { SAMPLES } = await server.ssrLoadModule("/samples.ts");
    return { library, samples: SAMPLES, systemPrompt: library.prompt(promptOptions) };
  } finally {
    await server.close();
  }
};

/** The environment of a `claude` that no surrounding session or API key influences. */
const childEnv = () =>
  Object.fromEntries(
    Object.entries(process.env).filter(([name]) => name === ENV_CONFIG_DIR || !ENV_INHERITED.test(name)),
  );

/** Ask Claude, and return the reply's chunks (`t` in ms after the first one) and how it ended. */
const ask = async (prompt, systemPrompt) => {
  const folder = mkdtempSync(path.join(os.tmpdir(), "openui-record-"));
  const promptFile = path.join(folder, "system-prompt.txt");
  const runFolder = path.join(folder, "run");
  mkdirSync(runFolder);
  writeFileSync(promptFile, systemPrompt);

  const child = spawn(
    "claude",
    [
      "-p",
      prompt,
      "--model",
      MODEL,
      "--safe-mode",
      "--output-format",
      "stream-json",
      "--verbose",
      "--include-partial-messages",
      "--system-prompt-file",
      promptFile,
      "--tools",
      "",
      "--strict-mcp-config",
      "--no-session-persistence",
    ],
    { cwd: runFolder, env: childEnv(), stdio: ["ignore", "pipe", "inherit"] },
  );
  const closed = new Promise((resolve, reject) => {
    child.on("error", reject);
    child.on("close", resolve);
  });
  // Handled below; without this, a failed start would be reported as unhandled first
  closed.catch(() => {});

  const chunks = [];
  let result = null;
  let start = 0;
  try {
    for await (const line of createInterface({ input: child.stdout })) {
      const now = performance.now();
      if (!line.startsWith("{")) continue;
      const message = JSON.parse(line);
      if (message.type === "result") result = message;
      // The thinking before the reply arrives as deltas of another type
      const delta = message.type === "stream_event" ? message.event.delta : undefined;
      if (delta?.type !== "text_delta" || delta.text === "") continue;
      if (chunks.length === 0) start = now;
      chunks.push({ t: Math.round(now - start), text: delta.text });
    }
    return { chunks, exitCode: await closed, result };
  } finally {
    rmSync(folder, { force: true, recursive: true });
  }
};

const gitConfig = (key) => spawnSync("git", ["config", key], { cwd: ROOT, encoding: "utf8" }).stdout?.trim() ?? "";

/** Lowercase letters and digits only, so "Example Group" matches the domain examplegroup.com. */
const squash = (text) => text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

/**
 * What identifies whoever records: Claude Code gives the model their email address, the model
 * can build on it (a company name from its domain), and a recording is public. Each part of a name
 * counts, and so do an email's local part and domain, and the first word of the organization.
 */
const readPersonalWords = () => {
  const { stdout } = spawnSync("claude", ["auth", "status", "--json"], { encoding: "utf8", env: childEnv() });
  const account = JSON.parse(stdout || "{}");
  if (!account.loggedIn || !account.email) throw new Error("Claude Code is not logged in, or its login is hidden");
  const emailParts = [account.email, gitConfig("user.email")].flatMap((email) => {
    const [local = "", domain = ""] = email.split("@");
    return [...local.split(/[^\p{L}\p{N}]+/u), domain.split(".").slice(0, -1).join(".")];
  });
  const organization = account.orgName ?? "";
  const words = [
    os.userInfo().username,
    ...emailParts,
    ...gitConfig("user.name").split(/\s+/),
    organization,
    organization.split(/\s+/)[0],
  ];
  return [...new Set(words.map(squash).filter((word) => word.length > 3))];
};

/** What keeps a reply from being published, as readable lines. */
const problemsOf = ({ chunks, exitCode, result }, library, personalWords) => {
  const text = chunks.map((chunk) => chunk.text).join("");
  const problems = [];
  if (exitCode !== 0 || result?.subtype !== "success" || result.is_error) {
    problems.push(`claude failed (exit ${exitCode}): ${result?.result ?? "no result"}`);
  }
  if (result && result.stop_reason !== "end_turn") problems.push(`the reply stopped early: ${result.stop_reason}`);
  if (!/^\s*root\s*=/.test(text)) problems.push("the reply does not start with root = …");
  // Around the program: one inside a string, for a code block, follows its opening quote or a \n
  if (/^\s*```/m.test(text)) problems.push("the reply has a code fence");

  const { meta, root } = createParser(library.toJSONSchema()).parse(text);
  if (!root) problems.push("the program has no root");
  if (meta.incomplete) problems.push("the program is incomplete");
  for (const name of meta.unresolved) problems.push(`${name} is used but not defined`);
  for (const name of meta.orphaned) problems.push(`${name} is defined but not used`);
  for (const error of meta.errors) problems.push(`${error.code} in ${error.statementId ?? "?"}: ${error.message}`);

  const squashedText = squash(text);
  const named = personalWords.filter((word) => squashedText.includes(word));
  if (named.length > 0) problems.push(`the reply names whoever recorded it: ${named.join(", ")}`);
  return problems;
};

/** The request and program that a follow-up continues: a sample's, or a recording's. */
const readEarlier = (follows, samples) => {
  const sample = samples.find(({ request }) => request === follows);
  if (sample) return { program: sample.program, prompt: sample.request };
  const { chunks, prompt } = JSON.parse(readFileSync(path.join(DIR_RECORDINGS, `${follows}.json`), "utf8"));
  return { program: chunks.map((chunk) => chunk.text).join(""), prompt };
};

/** The request to send: a follow-up's comes with the conversation before it. */
const withConversation = ({ follows, note, prompt }, samples) => {
  if (!follows) return prompt;
  const { program, prompt: earlierPrompt } = readEarlier(follows, samples);
  if (!program.includes(JSON.stringify(prompt))) throw new Error(`No button of "${follows}" sends: ${prompt}`);
  return `This is the conversation so far.

<user>
${earlierPrompt}
</user>

<assistant>
${program.trim()}
</assistant>

Reply to the user's next message:

${prompt}${note ? `\n\n(${note})` : ""}`;
};

/** One chunk per line, so a recording can be read and compared. */
const toJson = ({ chunks, ...rest }) => {
  const lines = chunks.map((chunk) => `    ${JSON.stringify(chunk)}`).join(",\n");
  const known = Object.entries(rest).filter(([, value]) => value !== undefined);
  const others = known.map(([key, value]) => `  ${JSON.stringify(key)}: ${JSON.stringify(value)}`);
  return `{\n${[`  "chunks": [\n${lines}\n  ]`, ...others].join(",\n")}\n}\n`;
};

const main = async () => {
  const id = process.argv[2] ?? "";
  if (!Object.hasOwn(REPLIES, id)) {
    console.error(`Name the reply to record: ${Object.keys(REPLIES).join(", ")}`);
    return 1;
  }
  const { follows, prompt, title } = REPLIES[id];
  const { library, samples, systemPrompt } = await loadExample();
  const request = withConversation(REPLIES[id], samples);
  const personalWords = readPersonalWords();
  console.log(`Recording "${title}" with ${MODEL}…`);
  const reply = await ask(request, systemPrompt);
  const problems = problemsOf(reply, library, personalWords);
  const program = reply.chunks.map((chunk) => chunk.text).join("");

  if (problems.length > 0) {
    mkdirSync(DIR_REJECTED, { recursive: true });
    const file = path.join(DIR_REJECTED, `${id}.txt`);
    writeFileSync(file, `${problems.map((problem) => `- ${problem}`).join("\n")}\n\n${program}\n`);
    console.error(`Not saved:\n${problems.map((problem) => `- ${problem}`).join("\n")}\nThe reply is in ${file}`);
    return 1;
  }

  mkdirSync(DIR_RECORDINGS, { recursive: true });
  const file = path.join(DIR_RECORDINGS, `${id}.json`);
  writeFileSync(file, toJson({ chunks: reply.chunks, follows, model: MODEL, prompt, title }));
  const seconds = ((reply.chunks.at(-1)?.t ?? 0) / 1000).toFixed(1);
  console.log(`Saved ${reply.chunks.length} chunks over ${seconds} s to ${file}\n\n${program}`);
  return 0;
};

process.exitCode = await main();
