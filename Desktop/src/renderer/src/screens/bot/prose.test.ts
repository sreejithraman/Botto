import { describe, expect, it } from "vitest";

import { FakeBottoService } from "../../../../fake/fakeService.ts";
import { BotProse } from "./prose.ts";

async function opened() {
  const service = new FakeBottoService({ replyDelayMs: 0 });
  const prose = new BotProse();
  const bot = (await service.snapshot()).bot;
  if (!bot) throw new Error("The default seed has a bot");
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
