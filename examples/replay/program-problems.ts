/**
 * What is wrong with a program, as sentences for whoever wrote it. The renderer's errors leave out
 * what it can draw around: a name that is never defined, one that is never used, a missing bracket.
 */
import type { OpenUIError, ParseResult } from "openui-custom-elements-lang";

/** How a program is written. */
export const URL_SYNTAX = "https://www.openui.com/docs/openui-lang/syntax";

export interface Problem {
  /** The part of the text that links to `URL_SYNTAX`. */
  link?: string;
  text: string;
}

const describeError = ({ code, component, message, statementId }: OpenUIError): Problem => {
  if (code === "parse-failed") {
    return {
      link: "OpenUI Lang",
      text: 'This isn\'t an OpenUI Lang program. Every line gives something a name, such as: text = TextContent("Hello").',
    };
  }
  if (code === "no-root") {
    return {
      link: "root",
      text: "There is no root line. Start the program with one, such as: root = Stack([text]).",
    };
  }
  // The renderer's message lists every component there is
  if (code === "unknown-component" && component) return { text: `There is no component named ${component}.` };
  return { text: statementId ? `In ${statementId}: ${message}` : message };
};

/** The problems of a complete program: none when all of it can be drawn. */
export const problemsOf = (result: ParseResult | undefined, errors: OpenUIError[]): Problem[] => {
  const problems = errors.map(describeError);
  if (result?.meta.incomplete) {
    problems.push({ text: "The program stops too early: a bracket or a quote is never closed." });
  }
  for (const name of result?.meta.unresolved ?? []) problems.push({ text: `${name} is used, but never defined.` });
  for (const name of result?.meta.orphaned ?? []) problems.push({ text: `${name} is defined, but never used.` });
  // The same component can be missing in several places
  return [...new Map(problems.map((problem) => [problem.text, problem])).values()];
};
