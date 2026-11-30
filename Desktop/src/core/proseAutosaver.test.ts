// BottoCore's ProseAutosaverTests (Tests/BottoCoreTests/ProseAutosaverTests.swift),
// case for case, plus the conflict answer only Desktop has (`keepMine`).
import { describe, expect, it } from "vitest";

import { BottoServiceError } from "../contract/service.ts";
import { ProseAutosaver, type ProseSave } from "./proseAutosaver.ts";

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Holds a save open until the test releases it. */
class Gate {
  private isEntered = false;
  private isReleased = false;
  private entryWaiters: (() => void)[] = [];
  private releaseWaiters: (() => void)[] = [];

  async wait(): Promise<void> {
    this.isEntered = true;
    for (const resume of this.entryWaiters.splice(0)) resume();
    if (this.isReleased) return;
    await new Promise<void>((resolve) => this.releaseWaiters.push(resolve));
  }

  async entered(): Promise<void> {
    if (this.isEntered) return;
    await new Promise<void>((resolve) => this.entryWaiters.push(resolve));
  }

  release(): void {
    this.isReleased = true;
    for (const resume of this.releaseWaiters.splice(0)) resume();
  }
}

async function waitForSaved(saver: ProseAutosaver): Promise<void> {
  const deadline = Date.now() + 5_000;
  while (saver.state.kind !== "saved" && Date.now() < deadline) await sleep(10);
  expect(saver.state.kind, "Autosave did not reach saved within 5 seconds").toBe("saved");
}

const offline = () => new Error("Offline.");

describe("ProseAutosaver, as BottoCore", () => {
  it("saves only the newest text of a typing burst", async () => {
    const saves: string[] = [];
    const saver = new ProseAutosaver("start", async (value) => void saves.push(value), 20);
    saver.edit("s");
    saver.edit("st");
    saver.edit("still typing");
    expect(saver.state.kind).toBe("pending");
    await waitForSaved(saver);
    expect(saves).toEqual(["still typing"]);
    expect(saver.state.kind).toBe("saved");
  });

  it("saves nothing when the text is reverted before the pause ends", async () => {
    const saves: string[] = [];
    const saver = new ProseAutosaver("same", async (value) => void saves.push(value), 20);
    saver.edit("changed");
    saver.edit("same");
    await sleep(80);
    expect(saves).toEqual([]);
  });

  // Closing the editor is a flush, so both apps retry a failed save when it closes.
  it("retries a failed save when the editor closes", async () => {
    const log = { attempts: [] as string[], fail: true };
    const saver = new ProseAutosaver(
      "",
      async (value) => {
        log.attempts.push(value);
        if (log.fail) throw offline();
      },
      60_000,
    );
    saver.edit("remember the milk");
    await saver.flush();
    expect(saver.state).toMatchObject({ kind: "failed", message: "Offline." });
    expect(saver.text).toBe("remember the milk");
    log.fail = false;
    await saver.flush();
    expect(log.attempts).toEqual(["remember the milk", "remember the milk"]);
    expect(saver.state.kind).toBe("saved");
  });

  // An edit typed while a save is underway waits the full pause after that keystroke, not only for the save to end.
  it("waits the full pause for an edit typed during a save", async () => {
    const gate = new Gate();
    const writes: [string, number][] = [];
    const saver = new ProseAutosaver(
      "",
      async (value) => {
        if (value === "first") await gate.wait();
        writes.push([value, performance.now()]);
      },
      300,
    );
    saver.edit("first");
    const flushing = saver.flush();
    await gate.entered();
    saver.edit("second");
    const typed = performance.now();
    gate.release();
    await flushing;
    expect(writes.map(([value]) => value)).toEqual(["first"]);
    while (writes.length < 2) await sleep(10);
    expect(writes.map(([value]) => value)).toEqual(["first", "second"]);
    expect(writes[1]![1] - typed).toBeGreaterThanOrEqual(295);
  });

  // A pause that ends while a save is underway waits for it. A keystroke typed during that wait starts a new pause.
  it("starts a fresh pause for a keystroke typed while an ended pause waits", async () => {
    const gate = new Gate();
    const writes: [string, number][] = [];
    const saver = new ProseAutosaver(
      "",
      async (value) => {
        if (value === "A") await gate.wait();
        writes.push([value, performance.now()]);
      },
      100,
    );
    saver.edit("A");
    const flushing = saver.flush();
    await gate.entered();
    saver.edit("AB");
    await sleep(250); // AB's pause ends and waits for A.
    saver.edit("ABC");
    const typed = performance.now();
    gate.release();
    await flushing;
    while (writes.length < 2) await sleep(10);
    await sleep(50);
    expect(writes.map(([value]) => value)).toEqual(["A", "ABC"]);
    expect(writes[1]![1] - typed).toBeGreaterThanOrEqual(95);
  });

  it("never lets a reload that started before a save replace the saved text", async () => {
    const log = { fail: true, host: "host" };
    const expectedSeen: string[] = [];
    const saver = new ProseAutosaver(
      "host",
      async (value, expected) => {
        if (log.fail) throw offline();
        expectedSeen.push(expected);
        expect(expected).toBe(log.host);
        log.host = value;
      },
      60_000,
    );
    saver.edit("draft");
    await saver.flush();
    expect(saver.state.kind).toBe("failed");
    const gate = new Gate();
    const reloading = saver.reload(async () => {
      await gate.wait();
      return "host";
    });
    await gate.entered();
    log.fail = false;
    await saver.flush(); // Try again succeeds while the reload is still reading.
    gate.release();
    await reloading;
    expect(saver.text).toBe("draft");
    expect(saver.state.kind).toBe("saved");
    expect(log.host).toBe("draft");
    expect(expectedSeen).toEqual(["host"]);
  });

  it("stays saved when a reload fails after a successful retry", async () => {
    const log = { fail: true };
    const saver = new ProseAutosaver(
      "host",
      async () => {
        if (log.fail) throw offline();
      },
      60_000,
    );
    saver.edit("draft");
    await saver.flush();
    const gate = new Gate();
    const reloading = saver.reload(async () => {
      await gate.wait();
      throw offline();
    });
    await gate.entered();
    log.fail = false;
    await saver.flush();
    gate.release();
    await reloading;
    expect(saver.state.kind).toBe("saved");
  });

  it("writes a revert typed during a save after it", async () => {
    const gate = new Gate();
    let host = "original";
    const writes: string[] = [];
    const saver = new ProseAutosaver(
      host,
      async (value, expected) => {
        if (value === "intermediate") await gate.wait();
        expect(expected).toBe(host);
        host = value;
        writes.push(value);
      },
      60_000,
    );
    saver.edit("intermediate");
    const first = saver.flush();
    await gate.entered();
    saver.edit("original");
    const second = saver.flush();
    expect(writes).toEqual([]);
    gate.release();
    await first;
    await second;
    expect(writes).toEqual(["intermediate", "original"]);
    expect(host).toBe("original");
    expect(saver.state.kind).toBe("saved");
  });

  it("refreshes clean prose without overwriting an edit made during the read", async () => {
    const replaced: string[] = [];
    const saver = new ProseAutosaver("Old host text", async (_value, expected) => void replaced.push(expected), 60_000);
    saver.refresh("Current host text", saver.refreshRevision);
    expect(saver.text).toBe("Current host text");

    const readRevision = saver.refreshRevision;
    saver.edit("My draft");
    saver.refresh("A host update", readRevision);
    expect(saver.text).toBe("My draft");
    await saver.flush();
    expect(replaced).toEqual(["Current host text"]);
  });

  it("keeps the draft until an explicit reload", async () => {
    const current = "Host updated this";
    const saver = new ProseAutosaver(
      "Previous host text",
      async (_value, expected) => {
        expect(expected).toBe("Previous host text");
        throw new BottoServiceError({ code: "conflict", message: "This changed somewhere else.", currentText: current });
      },
      60_000,
    );
    saver.edit("Keep my draft");
    await saver.flush();
    expect(saver.text).toBe("Keep my draft");
    expect(saver.hasUnsavedEdits).toBe(true);
    await saver.reload(async () => current);
    expect(saver.text).toBe(current);
    expect(saver.hasUnsavedEdits).toBe(false);
  });
});

describe("ProseAutosaver on Desktop", () => {
  /** A host that refuses a save whose expected text it no longer holds, as the service does. */
  function host(initial: string) {
    const state = { text: initial, writes: [] as { value: string; expected: string }[] };
    const save: ProseSave = async (value, expected) => {
      state.writes.push({ value, expected });
      if (expected !== state.text) {
        throw new BottoServiceError({ code: "conflict", message: "This changed somewhere else.", currentText: state.text });
      }
      state.text = value;
    };
    return { state, save };
  }

  it("keeps the person's text on a conflict, and saves it over the host's only when asked", async () => {
    const remote = host("Warm and brief.");
    const saver = new ProseAutosaver("Warm and brief.", remote.save, 60_000);
    remote.state.text = "Warm, brief, and asks first."; // Another device saved meanwhile.
    saver.edit("Warm and very brief.");
    await saver.flush();

    const state = saver.state;
    expect(state.kind).toBe("failed");
    const error = state.kind === "failed" ? state.error : undefined;
    expect(BottoServiceError.is(error, "conflict")).toBe(true);
    expect((error as BottoServiceError).currentText).toBe("Warm, brief, and asks first.");
    expect(saver.text).toBe("Warm and very brief.");
    expect(remote.state.text).toBe("Warm, brief, and asks first.");

    // Trying again doesn't overwrite the host either.
    await saver.flush();
    expect(remote.state.text).toBe("Warm, brief, and asks first.");

    await saver.keepMine();
    expect(remote.state.text).toBe("Warm and very brief.");
    expect(remote.state.writes.at(-1)).toEqual({ value: "Warm and very brief.", expected: "Warm, brief, and asks first." });
    expect(saver.state.kind).toBe("saved");
    expect(saver.hasUnsavedEdits).toBe(false);
  });

  it("keeps mine over the latest host text, not the one first shown", async () => {
    const remote = host("one");
    const saver = new ProseAutosaver("one", remote.save, 60_000);
    remote.state.text = "two";
    saver.edit("mine");
    await saver.flush();
    remote.state.text = "three";
    // Typing on shows the newer conflict; keeping mine then replaces "three".
    saver.edit("mine, still");
    await saver.flush();
    expect(remote.state.text).toBe("three");
    await saver.keepMine();
    expect(remote.state.text).toBe("mine, still");
    expect(remote.state.writes.at(-1)).toEqual({ value: "mine, still", expected: "three" });
  });

  it("waits for a save underway, and a pause waiting on it, before keeping mine", async () => {
    const gate = new Gate();
    const remote = host("one");
    const save: ProseSave = async (value, expected) => {
      if (value === "slow") await gate.wait();
      await remote.save(value, expected);
    };
    const saver = new ProseAutosaver("one", save, 20);
    remote.state.text = "two";
    saver.edit("mine");
    await saver.flush(); // Conflict: the host holds "two".
    saver.edit("slow");
    const flushing = saver.flush();
    await gate.entered();
    saver.edit("slow and steady"); // A pause starts while "slow" is underway.
    const keeping = saver.keepMine();
    gate.release();
    await flushing;
    await keeping;
    await sleep(60);
    // "slow" conflicted against "two"; keeping mine saved the latest text over "two", once.
    expect(remote.state.text).toBe("slow and steady");
    expect(remote.state.writes.map((write) => write.value)).toEqual(["mine", "slow", "slow and steady"]);
    expect(saver.state.kind).toBe("saved");
  });

  it("counts a save as underway from the moment it shows as saving", async () => {
    const seen: boolean[] = [];
    const saver = new ProseAutosaver("", async () => {}, 60_000);
    saver.subscribe(() => {
      if (saver.snapshot().state.kind === "saving") seen.push(saver.snapshot().hasUnsavedEdits);
    });
    saver.edit("hello");
    await saver.flush();
    expect(seen).toEqual([true]);
    expect(saver.hasUnsavedEdits).toBe(false);
  });

  // Leaving the bot's page starts a flush without waiting; Restart flushes again and waits (W41).
  it("finishes a flush only once a save an earlier flush started has ended", async () => {
    const gate = new Gate();
    const host = { text: "" };
    const saver = new ProseAutosaver(
      "",
      async (value) => {
        await gate.wait();
        host.text = value;
      },
      60_000,
    );
    saver.edit("Kind and brief.");
    void saver.flush();
    await gate.entered();
    let done = false;
    const second = saver.flush().then(() => (done = true));
    await sleep(20);
    expect(done).toBe(false);
    expect(saver.hasUnsavedEdits).toBe(true);
    gate.release();
    await second;
    expect(host.text).toBe("Kind and brief.");
    expect(saver.hasUnsavedEdits).toBe(false);
  });

  it("keeps the text and the failure of a save that failed after nobody waited, and the next flush retries it", async () => {
    const attempts: string[] = [];
    let fail = true;
    const saver = new ProseAutosaver(
      "",
      async (value) => {
        attempts.push(value);
        if (fail) throw offline();
      },
      60_000,
    );
    saver.edit("- Has a cat called Miso.");
    void saver.flush();
    await sleep(0);
    await sleep(0);
    expect(saver.state).toMatchObject({ kind: "failed", message: "Offline." });
    expect(saver.text).toBe("- Has a cat called Miso.");
    expect(saver.hasUnsavedEdits).toBe(true);
    fail = false;
    await saver.flush();
    expect(attempts).toEqual(["- Has a cat called Miso.", "- Has a cat called Miso."]);
    expect(saver.hasUnsavedEdits).toBe(false);
  });

  it("tells listeners about each change, with a stable snapshot between them", async () => {
    const saver = new ProseAutosaver("", async () => {}, 10);
    const seen: string[] = [];
    saver.subscribe(() => seen.push(`${saver.snapshot().state.kind}:${saver.snapshot().hasUnsavedEdits}`));
    const before = saver.snapshot();
    expect(saver.snapshot()).toBe(before);
    saver.edit("hello");
    await waitForSaved(saver);
    await sleep(0);
    expect(seen[0]).toBe("pending:true");
    expect(seen.at(-1)).toBe("saved:false");
    expect(saver.snapshot().hasUnsavedEdits).toBe(false);
  });
});
