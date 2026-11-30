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
}

export class BotProse {
  private drafts: ProseDrafts | undefined;
  private readonly listeners = new Set<() => void>();
  /** The host's bot, kept current from the service's events, even while the page is closed. */
  private liveBotId: string | undefined;
  private watching: (() => void) | undefined;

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
   * Follows the host's bot from now on. The page calls this with the bot its
   * snapshot shows, before reading the brain, so an event during that first read
   * isn't missed; after that, the service's events keep it current even while
   * the page is closed.
   */
  follow(service: BottoService, botId: string | undefined): void {
    this.watching ??= service.subscribe((event) => {
      if (event.type === "bot") this.setLiveBot(event.bot?.id);
    });
    this.setLiveBot(botId);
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
    const owned = <T>(save: () => Promise<T>) => {
      if (this.drafts?.scope !== scope || this.liveBotId !== botId) {
        return Promise.reject(new BottoServiceError({ code: "disconnected", message: "This is another bot's page now." }));
      }
      return save();
    };
    drafts?.soul.dispose();
    drafts?.memory.dispose();
    this.drafts = {
      botId,
      scope,
      soul: new ProseAutosaver(brain.soulMarkdown, (value, expected) => owned(() => service.saveSoul(value, { expected }))),
      memory: new ProseAutosaver(brain.memoryMarkdown, (value, expected) => owned(() => service.saveMemory(value, { expected }))),
      skills: brain.skills,
    };
    for (const listener of this.listeners) listener();
    return this.drafts;
  }

  /**
   * Drafts that can be copied but never saved: written for a bot the host no
   * longer has, or replaced by another bot's read.
   */
  orphaned(drafts: ProseDrafts | undefined = this.drafts): boolean {
    return drafts !== undefined && (drafts.scope !== this.drafts?.scope || this.liveBotId !== drafts.botId);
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
