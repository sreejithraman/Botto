export type EngineErrorCode =
  | "executableNotFound"
  | "invalidExecutable"
  | "serverStopped"
  | "pairingInProgress"
  | "pairingFailed"
  | "invalidTunnel";

const messages: Record<EngineErrorCode, string> = {
  executableNotFound:
    "Couldn’t find the bundled T3 engine or a t3 executable on PATH. Set the T3 executable in Botto Settings.",
  invalidExecutable: "The t3 path in Botto Settings must point to an executable file.",
  serverStopped: "Start the local T3 server first.",
  pairingInProgress: "A pairing link is already being generated. Try again in a moment.",
  pairingFailed: "T3 couldn’t generate a pairing link. Try again or restart the local server.",
  invalidTunnel: "Enter the tunnel’s HTTPS address, such as https://botto.example.com, with nothing after it.",
};

/** A failure the supervisor explains in plain words. */
export class EngineError extends Error {
  readonly code: EngineErrorCode;

  constructor(code: EngineErrorCode) {
    super(messages[code]);
    this.name = "EngineError";
    this.code = code;
  }
}
