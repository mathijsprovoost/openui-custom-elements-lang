/**
 * The replies `scripts/record.mjs` recorded, one per file in `recordings/`. A reply to a button of
 * another recording names it in `follows`: it is played when that button is clicked, not picked as
 * a source. A reply to a button of a sample (samples.ts) names the sample's request there.
 */
import type { Chunk } from "./player.js";

/** A recorded reply, as `scripts/record.mjs` writes it. */
export interface Recording {
  chunks: Chunk[];
  /** The recording whose button sent this request, or the request of the sample that did. */
  follows?: string;
  /** The model that replied. */
  model: string;
  /** The request it replied to. */
  prompt: string;
  title: string;
}

export interface NamedRecording extends Recording {
  /** The file's name, without its extension. */
  id: string;
}

const FILE_NAME = /([^/]+)\.json$/;

/**
 * Requests for the form of a conversation's first reply, by that reply's id. The form is still on
 * the page with the visitor's values, so the page goes back to it. In an app, these would go to the
 * model like any other request.
 */
export const REQUESTS_BACK_TO_FORM: Record<string, string[]> = {
  form: ["Show me the Northwind Notes upgrade setup form again", "Show the upgrade setup form again"],
};

export const RECORDINGS: NamedRecording[] = Object.entries(
  import.meta.glob<Recording>("./recordings/*.json", { eager: true, import: "default" }),
).map(([path, recording]) => ({ ...recording, id: FILE_NAME.exec(path)?.[1] ?? path }));

export const programOf = ({ chunks }: Recording): string => chunks.map((chunk) => chunk.text).join("");

/**
 * What names the conversation that the reply `id` belongs to: the id of its first reply, or the
 * request when that is a sample.
 */
const conversationOf = (id: string | undefined): string | undefined =>
  RECORDINGS.find((recording) => recording.id === id)?.follows ?? id;

/** Whether a request that a button of the reply `id` sent asks for the first reply's form. */
export const isBackToForm = (id: string | undefined, request: string): boolean =>
  REQUESTS_BACK_TO_FORM[conversationOf(id) ?? ""]?.includes(request) ?? false;

/**
 * The recorded answer to a request that a button of the reply `id` sent, if there is one. A
 * follow-up's buttons can ask what the first reply's did, so it shares that reply's answers.
 */
export const findAnswer = (id: string | undefined, request: string): NamedRecording | undefined => {
  const conversation = conversationOf(id);
  if (conversation === undefined) return undefined;
  return RECORDINGS.find((recording) => recording.follows === conversation && recording.prompt === request);
};
