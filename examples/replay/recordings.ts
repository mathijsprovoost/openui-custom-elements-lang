/**
 * The replies `scripts/record.mjs` recorded, one per file in `recordings/`. A reply to a button of
 * another recording names it in `follows`: it is played when that button is clicked, not picked as
 * a source.
 */
import type { Chunk } from "./player.js";

/** A recorded reply, as `scripts/record.mjs` writes it. */
export interface Recording {
  chunks: Chunk[];
  /** The recording whose button sent this request. */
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

export const RECORDINGS: NamedRecording[] = Object.entries(
  import.meta.glob<Recording>("./recordings/*.json", { eager: true, import: "default" }),
).map(([path, recording]) => ({ ...recording, id: FILE_NAME.exec(path)?.[1] ?? path }));

export const programOf = ({ chunks }: Recording): string => chunks.map((chunk) => chunk.text).join("");

/**
 * The recorded answer to a request that a button of the recording `id` sent, if there is one. A
 * follow-up's buttons can ask what the first reply's did, so it shares that reply's answers.
 */
export const findAnswer = (id: string | undefined, request: string): NamedRecording | undefined => {
  const askedIn = RECORDINGS.find((recording) => recording.id === id);
  if (!askedIn) return undefined;
  const conversation = askedIn.follows ?? askedIn.id;
  return RECORDINGS.find((recording) => recording.follows === conversation && recording.prompt === request);
};
