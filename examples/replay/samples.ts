/**
 * Programs to stream without a recording: the showcase, which draws every component and variant
 * (and the long unbreakable string in each text container), and the prompt's own examples.
 */
import { promptOptions } from "./definitions.js";
import showcase from "./samples/showcase.openui?raw";

export interface Sample {
  program: string;
  /** What the user asked, when the program is a reply. */
  request?: string;
  title: string;
}

const PARAGRAPH_BREAK = "\n\n";
const USER_PREFIX = "User: ";

/** A prompt example is the user's request, a blank line, then the program. */
const fromPromptExample = (example: string): Sample => {
  const [request = "", ...program] = example.split(PARAGRAPH_BREAK);
  const text = request.replace(USER_PREFIX, "");
  return { program: program.join(PARAGRAPH_BREAK), request: text, title: text };
};

export const SAMPLES: Sample[] = [
  { program: showcase.trim(), title: "Showcase: every component and variant" },
  ...(promptOptions.examples ?? []).map(fromPromptExample),
];
