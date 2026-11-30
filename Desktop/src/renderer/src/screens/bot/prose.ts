/**
 * The bot's personality and memory drafts for this window. They outlive the
 * bot's page, as BottoMac's store keeps them, so a save that failed is still
 * there to retry, and quitting can ask about it (leave.tsx).
 */
import type { BotBrain } from "../../../../contract/model.ts";
import { type BottoService, BottoServiceError } from "../../../../contract/service.ts";
import { ProseAutosaver } from "../../../../core/proseAutosaver.ts";

export type ProsePart = "soul" | "memory";

export const proseParts: readonly ProsePart[] = ["soul", "memory"];

/** What each part is called, in the page and when quitting. */
export const proseTitle = (part: ProsePart, botName: string): string =>
  part === "soul" ? "Personality" : `What ${botName} remembers`;

export interface ProseDrafts {
  /** The bot these drafts belong to. They save only while the host's bot is still this one. */
  readonly botId: string;
  /** That bot's workspace. */
  readonly scope: string;
  readonly soul: ProseAutosaver;
  readonly memory: ProseAutosaver;
  /** The skills the same read found, kept with the drafts so the page shows them while offline. */
  readonly skills: readonly string[];
  /** The bot's folder on this computer, from the same read. */
  readonly workspaceRoot: string;
}

export class BotProse {
  private drafts: ProseDrafts | undefined;
  private readonly listeners = new Set<() => void>();
  /** The host's bot, kept current from the service's events, even while the page is closed. */
  private liveBotId: string | undefined;
  /** Settles once the host's bot is known; saves wait for it. */
  private live: Promise<void> | undefined;
  private following = false;
  /** Bot events that arrive while a snapshot loads, applied on top of it. */
  private pending: { readonly id: string | undefined }[] | undefined;

  /** The drafts, once a brain has loaded. */
  readonly current = (): ProseDrafts | undefined => this.drafts;

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  /**
   * What a host read may replace: each draft's revision, taken before the read
   * starts, so an edit made while it reads is kept.
   */
  revisions(): Readonly<Record<ProsePart, number | undefined>> {
    return { soul: this.drafts?.soul.refreshRevision, memory: this.drafts?.memory.refreshRevision };
  }

  /**
   * Follows the host's bot from now on, from the service itself rather than any
   * render, so nothing the page does can overrule a newer event. Bot events that
   * arrive while the first snapshot loads apply on top of it, in order, as the
   * shell's own snapshot does. Later calls return the same wait, or try the
   * snapshot again if it failed.
   */
  follow(service: BottoService): Promise<void> {
    if (this.live) return this.live;
    if (!this.following) {
      this.following = true;
      service.subscribe((event) => {
        if (event.type !== "bot") return;
        if (this.pending) this.pending.push({ id: event.bot?.id });
        else this.setLiveBot(event.bot?.id);
      });
    }
    this.pending = [];
    const live = service.snapshot().then(
      (snapshot) => {
        const latest = this.pending?.at(-1);
        this.pending = undefined;
        this.setLiveBot(latest ? latest.id : snapshot.bot?.id);
      },
      () => {
        // Without a snapshot the bot stays unknown, so nothing saves, until an event
        // names it or the page asks again.
        const latest = this.pending?.at(-1);
        this.pending = undefined;
        if (latest) this.setLiveBot(latest.id);
        if (this.live === live) this.live = undefined;
      },
    );
    this.live = live;
    return live;
  }

  private setLiveBot(botId: string | undefined): void {
    if (this.liveBotId === botId) return;
    this.liveBotId = botId;
    for (const listener of this.listeners) listener();
  }

  /** Takes a freshly read brain: the same bot's drafts refresh where nothing was edited; another bot's start over. */
  take(service: BottoService, botId: string, brain: BotBrain, revisions: Readonly<Record<ProsePart, number | undefined>>): ProseDrafts {
    const scope = `${botId}\n${brain.workspaceRoot}`;
    const drafts = this.drafts;
    if (drafts?.scope === scope) {
      drafts.soul.refresh(brain.soulMarkdown, revisions.soul);
      drafts.memory.refresh(brain.memoryMarkdown, revisions.memory);
      this.drafts = { ...drafts, skills: brain.skills };
      for (const listener of this.listeners) listener();
      return this.drafts;
    }
    // These drafts save only while they are the page's own and the host's bot is theirs.
    let soul: ProseAutosaver | undefined;
    const owned = async <T>(save: () => Promise<T>): Promise<T> => {
      await this.live;
      if (this.drafts?.soul !== soul || soul === undefined || this.liveBotId !== botId) {
        throw new BottoServiceError({ code: "disconnected", message: "This is another bot's page now." });
      }
      return save();
    };
    soul = new ProseAutosaver(brain.soulMarkdown, (value, expected) => owned(() => service.saveSoul(value, { expected })));
    drafts?.soul.dispose();
    drafts?.memory.dispose();
    this.drafts = {
      botId,
      scope,
      soul,
      memory: new ProseAutosaver(brain.memoryMarkdown, (value, expected) => owned(() => service.saveMemory(value, { expected }))),
      skills: brain.skills,
      workspaceRoot: brain.workspaceRoot,
    };
    for (const listener of this.listeners) listener();
    return this.drafts;
  }

  /**
   * Drafts that can be copied but never saved: written for a bot the host no
   * longer has, or replaced by another bot's read.
   */
  orphaned(drafts: ProseDrafts | undefined = this.drafts): boolean {
    // A same-bot refresh keeps the same autosavers; any other read replaces them.
    return drafts !== undefined && (drafts.soul !== this.drafts?.soul || this.liveBotId !== drafts.botId);
  }

  /** The parts with edits not yet saved. */
  unsaved(drafts: ProseDrafts | undefined = this.drafts): readonly ProsePart[] {
    return drafts ? proseParts.filter((part) => drafts[part].hasUnsavedEdits) : [];
  }

  /** Saves every waiting edit now. */
  async flush(drafts: ProseDrafts | undefined = this.drafts): Promise<void> {
    if (drafts) await Promise.all([drafts.soul.flush(), drafts.memory.flush()]);
  }
}

/** This window's drafts. */
export const botProse = new BotProse();
