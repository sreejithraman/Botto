import { describe, expect, it, vi } from "vitest";

import { FakeBottoService } from "../../../../fake/fakeService.ts";
import { BotProse } from "./prose.ts";

async function opened() {
  const service = new FakeBottoService({ replyDelayMs: 0 });
  const prose = new BotProse();
  const bot = (await service.snapshot()).bot;
  if (!bot) throw new Error("The default seed has a bot");
  prose.follow(service, bot.id);
  const drafts = prose.take(service, bot.id, await service.loadBrain(), prose.revisions());
  return { service, prose, drafts, bot };
}

describe("the bot's prose drafts", () => {
  it("save to the bot they were written for, and report what's unsaved until then", async () => {
    const { service, prose, drafts } = await opened();
    drafts.soul.edit("Kind and brief.");
    expect(prose.unsaved()).toEqual(["soul"]);
    await prose.flush();
    expect(prose.unsaved()).toEqual([]);
    expect((await service.loadBrain()).soulMarkdown).toBe("Kind and brief.");
  });

  it("never save into another bot, and say they can only be copied", async () => {
    const { service, prose, drafts } = await opened();
    // The host's bot goes away (a fresh install), with a matching default brain.
    service.reset("fresh");
    drafts.memory.edit("- Written for the old bot.");
    await prose.flush();
    expect(prose.orphaned()).toBe(true);
    expect(prose.unsaved()).toEqual(["memory"]);
    expect(drafts.memory.state).toMatchObject({ kind: "failed" });
    expect((await service.loadBrain()).memoryMarkdown).toBe("");
  });

  it("follow the host's bot from before the first read, so a change during it isn't missed", async () => {
    const service = new FakeBottoService({ replyDelayMs: 0 });
    const prose = new BotProse();
    const bot = (await service.snapshot()).bot;
    if (!bot) throw new Error("The default seed has a bot");
    prose.follow(service, bot.id);
    const reading = service.loadBrain();
    // The host's bot goes away while the first read is underway.
    service.reset("fresh");
    const drafts = prose.take(service, bot.id, await reading, prose.revisions());
    expect(prose.orphaned()).toBe(true);
    drafts.soul.edit("Written for the old bot.");
    await prose.flush();
    expect(drafts.soul.state).toMatchObject({ kind: "failed" });
  });

  it("tell listeners when the host's bot changes", async () => {
    const { service, prose } = await opened();
    const heard = vi.fn();
    prose.subscribe(heard);
    service.reset("fresh");
    expect(heard).toHaveBeenCalled();
    expect(prose.orphaned()).toBe(true);
  });

  it("keep drafts another bot's read replaced unsaved and orphaned, so they're never reported saved", async () => {
    const { service, prose, drafts } = await opened();
    drafts.memory.edit("- Unsaved for the first bot.");
    // Another bot's brain arrives while these drafts still wait.
    prose.follow(service, "bot-other");
    const other = prose.take(service, "bot-other", await service.loadBrain(), prose.revisions());
    await prose.flush(drafts);
    expect(prose.orphaned(drafts)).toBe(true);
    expect(prose.unsaved(drafts)).toEqual(["memory"]);
    expect(prose.unsaved(other)).toEqual([]);
  });

  it("refresh only what wasn't edited when the same bot reads again", async () => {
    const { service, prose, drafts, bot } = await opened();
    const revisions = prose.revisions();
    drafts.soul.edit("Mine.");
    service.changeBrain({ soulMarkdown: "Theirs.", memoryMarkdown: "- New memory." });
    const again = prose.take(service, bot.id, await service.loadBrain(), revisions);
    expect(again.soul).toBe(drafts.soul);
    expect(again.soul.text).toBe("Mine.");
    expect(again.memory.text).toBe("- New memory.");
  });
});
