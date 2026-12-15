/**
 * Replays a response chunk by chunk, keeping the recorded gaps between chunks (scaled by the
 * speed). A program without a recording streams as simulated chunks at a steady rate.
 */

/** One piece of the response, and when it arrived: milliseconds after the first one. */
export interface Chunk {
  t: number;
  text: string;
}

/** A recorded reply, as `scripts/record.mjs` writes it. */
export interface Recording {
  chunks: Chunk[];
  /** The model that replied. */
  model: string;
  /** The request it replied to. */
  prompt: string;
  title: string;
}

export interface Player {
  /** Show every remaining chunk at once and end the stream. */
  finish(): void;
  readonly isDone: boolean;
  readonly isPlaying: boolean;
  /** Replace the chunks and start over, paused, with nothing shown. */
  load(chunks: Chunk[]): void;
  pause(): void;
  play(): void;
  /** 1 is the recorded pace. */
  setSpeed(speed: number): void;
}

/** About 40 chunks a second, which is roughly how fast a model's tokens arrive. */
const SIMULATED_INTERVAL_MS = 25;

/** Pieces of whitespace and up to 4 characters, about the size of a model's tokens. */
const SIMULATED_PIECE = /\s*\S{1,4}|\s+/g;

export const simulateChunks = (program: string): Chunk[] =>
  (program.match(SIMULATED_PIECE) ?? []).map((text, i) => ({ t: i * SIMULATED_INTERVAL_MS, text }));

export const createPlayer = (callbacks: {
  /** The response so far, and whether the stream has ended. */
  onText(text: string, isDone: boolean): void;
  /** Playing started or stopped (paused or done). */
  onStateChange(): void;
}): Player => {
  let chunks: Chunk[] = [];
  let index = 0;
  let isPlaying = false;
  let speed = 1;
  let text = "";
  let timer: ReturnType<typeof setTimeout> | undefined;

  const stop = () => {
    clearTimeout(timer);
    timer = undefined;
    isPlaying = false;
  };

  const emitNext = () => {
    const chunk = chunks[index];
    if (!chunk) return;
    text += chunk.text;
    index += 1;
    const isDone = index >= chunks.length;
    callbacks.onText(text, isDone);
    if (isDone) {
      stop();
      callbacks.onStateChange();
    } else {
      schedule();
    }
  };

  const schedule = () => {
    const previous = chunks[index - 1];
    const next = chunks[index];
    const gap = previous && next ? Math.max(0, next.t - previous.t) : 0;
    timer = setTimeout(emitNext, gap / speed);
  };

  return {
    get isDone() {
      return index >= chunks.length;
    },
    get isPlaying() {
      return isPlaying;
    },
    finish() {
      stop();
      if (index >= chunks.length) return;
      text = chunks.slice(index).reduce((all, chunk) => all + chunk.text, text);
      index = chunks.length;
      callbacks.onText(text, true);
      callbacks.onStateChange();
    },
    load(next) {
      stop();
      chunks = next;
      index = 0;
      text = "";
      callbacks.onStateChange();
    },
    pause() {
      if (!isPlaying) return;
      stop();
      callbacks.onStateChange();
    },
    play() {
      if (isPlaying || index >= chunks.length) return;
      isPlaying = true;
      callbacks.onStateChange();
      schedule();
    },
    setSpeed(next) {
      speed = next;
    },
  };
};
