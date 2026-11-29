import { describe, expect, it } from "vitest";

import { isLoggable, ServerLog, serverLogLines, stripColors } from "./log.ts";

describe("server log", () => {
  it("strips terminal colors", () => {
    expect(stripColors("\u001B[32mINFO\u001B[0m ready")).toBe("INFO ready");
  });

  it("leaves out pairing credentials and QR art", () => {
    for (const line of [
      "Token: ABCDEF",
      "  pairing token: abc",
      "100% done redirect=%3Ftoken%3DLAKEGEJJQXMT",
      "double %2523token%253DLAKEGEJJQXMT 100%",
      'body: "{\\"token\\":\\"LAKEGEJJQXMT\\"}"',
      "{'token': 'LAKEGEJJQXMT'}",
      "Pairing code: 1234",
      "see http://host:3774/pair#token=abc",
      "App: t3code://pair?pairingUrl=http%3A%2F%2Fhost%2Fpair%23token%3DABC",
      "open t3code://pair?host=x&token=ABC",
      "open t3code://pair?token=ABC",
      "redirect=%3Ftoken%3DABC",
      "[23:59:00.540] INFO (#647): Pairing token: ABC",
      '{"token":"LAKEGEJJQXMT"}',
      '{"token":"ABC"}',
      "INFO: Token: abc",
      "double %2523token%253DABC",
      "Your pairing code: 1234",
      "  █▀▀▀▀▀█ █ ▀▀██▀  ",
      "   ",
    ]) {
      expect(isLoggable(line), line).toBe(false);
    }
    expect(isLoggable("[23:59:00.540] INFO (#647): Listening on http://0.0.0.0:62083")).toBe(true);
    expect(isLoggable("Connection string: http://192.168.1.5:3774")).toBe(true);
    expect(isLoggable("Tokenizer ready; 3 codes loaded")).toBe(true);
    expect(isLoggable("bad escape %E0%A4%A")).toBe(true);
    expect(isLoggable("  code: 'EADDRINUSE',")).toBe(true);
    expect(isLoggable("SyntaxError: Unexpected token : in JSON at position 5")).toBe(true);
    expect(isLoggable("Uploaded 100% of the files")).toBe(true);
  });

  it("keeps the identity line and the most recent output", () => {
    const log = new ServerLog();
    log.reset("T3 engine: bundled v0.1.12");
    expect(log.append("Token: secret")).toBe(false);
    for (let index = 0; index < serverLogLines + 5; index++) log.append(`line ${index}`);
    expect(log.lines).toHaveLength(serverLogLines + 1);
    expect(log.lines[0]).toBe("T3 engine: bundled v0.1.12");
    expect(log.lines[1]).toBe("line 5");
    expect(log.lines.at(-1)).toBe(`line ${serverLogLines + 4}`);
  });

  it("shortens very long lines and starts over on reset", () => {
    const log = new ServerLog();
    log.append("x".repeat(5_000));
    expect(log.lines[0]).toHaveLength(1_000);
    log.reset();
    expect(log.lines).toEqual([]);
  });
});
