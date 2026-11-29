/** How many output lines the server log keeps, and how long each may be. */
export const serverLogLines = 100;
const lineLength = 1_000;
const ansiEscape = /\u001B\[[0-9;]*m/g;
const qrBlocks = /[▀▄█]/;
/** A token or pairing code anywhere in a line: a label, a JSON field, or a URL parameter. */
const credential = /\b(?:pairing\s+)?token"?\s*[:=]|\bpairing\s+code\s*[:=]|[?&#]token=/i;

/** Removes terminal colors from one line of engine output. */
export function stripColors(line: string): string {
  return line.replace(ansiEscape, "");
}

/**
 * Whether an output line may be shown and copied. The CLI also prints the
 * pairing credential as text and as terminal QR art; neither belongs in a log.
 */
export function isLoggable(line: string): boolean {
  const text = line.trim();
  return text !== "" && !qrBlocks.test(line) && ![text, decoded(text), decoded(decoded(text))].some((form) => credential.test(form));
}

function decoded(text: string): string {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}

/** The engine's recent output, newest last, after one line naming which engine runs. */
export class ServerLog {
  private identity: string | undefined;
  private output: string[] = [];

  get lines(): readonly string[] {
    return this.identity === undefined ? [...this.output] : [this.identity, ...this.output];
  }

  /** Starts a new run's log. */
  reset(identity?: string): void {
    this.identity = identity;
    this.output = [];
  }

  /** Adds an output line if it is loggable. True when the log changed. */
  append(line: string): boolean {
    if (!isLoggable(line)) return false;
    this.output.push(line.slice(0, lineLength));
    if (this.output.length > serverLogLines) this.output.shift();
    return true;
  }
}
