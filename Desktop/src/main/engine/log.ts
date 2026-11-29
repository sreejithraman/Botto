/** How many output lines the server log keeps, and how long each may be. */
export const serverLogLines = 100;
const lineLength = 1_000;
const ansiEscape = /\u001B\[[0-9;]*m/g;
const qrBlocks = /[▀▄█]/;
/** Ways the CLI or a log line can carry a pairing token or code. */
const credentials = [
  // A label line, as `t3 serve` prints: "Token: ...".
  /^(?:pairing\s+)?token\s*:/i,
  /\bpairing\s+(?:token|code)\s*[:=]/i,
  // A token value, plain or in (escaped) JSON; "Unexpected token : in JSON" isn't one.
  /\btoken(?:\\?["']\s*[:=]|\s*=|:)\s*\\?["']?[\w.~+/-]+/i,
  // A URL parameter or fragment.
  /[?&#]token=/i,
];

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
  const forms = [text, percentDecoded(text), percentDecoded(percentDecoded(text))];
  return text !== "" && !qrBlocks.test(line) && !forms.some((form) => credentials.some((pattern) => pattern.test(form)));
}

/** Decodes %XX escapes one level, leaving anything else (a stray %) as it is. */
function percentDecoded(text: string): string {
  return text.replace(/%([0-9a-f]{2})/gi, (_match, hex: string) => String.fromCharCode(Number.parseInt(hex, 16)));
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
