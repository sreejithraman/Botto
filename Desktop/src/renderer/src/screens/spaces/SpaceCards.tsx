/**
 * Every Space as a card, and the quiet Archived list under them. Each card
 * opens its Space; its menu (the ⋯ button, a right-click, or the context-menu
 * key) renames, pins, marks read and archives it. Archived Spaces restore here.
 */
import { type DragEvent, type ReactNode, useEffect, useRef, useState } from "react";

import type { Space } from "../../../../contract/model.ts";
import { BottoServiceError } from "../../../../contract/service.ts";
import { displayTitle, needsYou } from "../../../../core/shelf.ts";
import { BotFace, Button, LinkButton, MenuButton, type MenuEntry, Section, Tag, Tile, useToast } from "../../../../ui/components/index.ts";
import { Icon } from "../../../../ui/icons.tsx";
import { spaceDragType, spacePlace, useShell } from "../../../../ui/shell/index.ts";
import { shortTime } from "./order.ts";
import "./spaces.css";

/**
 * Runs a Space change, and says so in a toast when it fails. True when it went
 * through. A change that may have happened is never tried again for the person
 * (ADR 0005); the toast asks them to check first.
 */
function useSpaceAction() {
  const toast = useToast();
  return async (work: () => Promise<void>, failed: string, unsure = "It may have gone through. Check before trying again."): Promise<boolean> => {
    try {
      await work();
      return true;
    } catch (error) {
      if (BottoServiceError.is(error, "uncertain") || (error as { code?: string } | null)?.code === "uncertain") {
        toast.show(unsure);
      } else {
        const reason = error instanceof Error && error.message ? ` ${error.message}` : "";
        toast.show(`${failed}${reason}`);
      }
      return false;
    }
  };
}

/** Keyboard focus is nowhere: the control that had it just left the page. */
function focusIsFree(): boolean {
  return document.activeElement === null || document.activeElement === document.body;
}

/** Where focus goes once the cards catch up: after a card leaves, or once a restored one is back. */
type PendingFocus =
  | { readonly kind: "leaving"; readonly spaceId: string; readonly index: number }
  | { readonly kind: "returning"; readonly spaceId: string };

export function SpaceCards(props: {
  readonly cards: readonly Space[];
  readonly archived: readonly Space[];
  readonly now: Date;
}): ReactNode {
  const { cards, archived, now } = props;
  const { service, go } = useShell();
  const act = useSpaceAction();
  const [starting, setStarting] = useState(false);
  // "Start a Space" starts an unnamed Space and opens it; T3 names it from the first message (ADR 0014).
  const start = () => {
    if (starting) return;
    setStarting(true);
    let created: Space | undefined;
    void act(async () => {
      created = await service.createSpace();
    }, "The new Space didn’t start.", "A new Space may have started. Check your Spaces before starting another.")
      .then((started) => {
        if (started && created) go(spacePlace(created.id));
      })
      .finally(() => setStarting(false));
  };
  const grid = useRef<HTMLDivElement>(null);
  const pending = useRef<PendingFocus | undefined>(undefined);
  // Once the cards catch up with an archive or a restore, focus follows, but
  // only if nothing else has taken it meanwhile.
  useEffect(() => {
    const wanted = pending.current;
    if (!wanted) return;
    const present = cards.some((space) => space.id === wanted.spaceId);
    if (wanted.kind === "leaving" ? present : !present) return;
    pending.current = undefined;
    if (!focusIsFree()) return;
    if (wanted.kind === "leaving") {
      const opens = grid.current?.querySelectorAll<HTMLElement>(".b-tile__open, .spaces-new");
      opens?.[Math.min(wanted.index, opens.length - 1)]?.focus();
    } else {
      grid.current?.querySelector<HTMLElement>(`[data-space-id="${CSS.escape(wanted.spaceId)}"] .b-tile__open`)?.focus();
    }
  }, [cards]);
  const expect = (focus: PendingFocus) => (pending.current = focus);
  // A failed action lets go of its own focus target only, not a newer action's.
  const release = (spaceId: string) => {
    if (pending.current?.spaceId === spaceId) pending.current = undefined;
  };

  return (
    <Section title="Spaces" className="spaces">
      <div className="spaces__grid" ref={grid}>
        {cards.map((space, index) => (
          <SpaceCard
            key={space.id}
            space={space}
            now={now}
            onArchiving={(archiving) => (archiving ? expect({ kind: "leaving", spaceId: space.id, index }) : release(space.id))}
            onRestoring={(restoring) => (restoring ? expect({ kind: "returning", spaceId: space.id }) : release(space.id))}
          />
        ))}
        <button type="button" className="spaces-new" onClick={start} aria-busy={starting || undefined}>
          <Icon name="plus" size={18} />
          <span>Start a Space</span>
        </button>
      </div>
      {archived.length > 0 && (
        <Archived
          spaces={archived}
          onRestoring={(spaceId, restoring) => (restoring ? expect({ kind: "returning", spaceId }) : release(spaceId))}
        />
      )}
    </Section>
  );
}

function SpaceCard(props: {
  readonly space: Space;
  readonly now: Date;
  /** True as an archive starts, false if it fails: focus moves on once the card leaves. */
  readonly onArchiving: (archiving: boolean) => void;
  /** True as Undo restores it, false if that fails: focus follows the card back. */
  readonly onRestoring: (restoring: boolean) => void;
}): ReactNode {
  const { space, now, onArchiving, onRestoring } = props;
  const { service, go, look, botName, activity, changeSpaceIcon } = useShell();
  const act = useSpaceAction();
  const toast = useToast();
  const [renaming, setRenaming] = useState(false);
  const card = useRef<HTMLDivElement>(null);
  const title = displayTitle(space);
  // After renaming, focus returns to the card, unless the person took it somewhere else.
  const refocus = useRef(false);
  useEffect(() => {
    if (renaming || !refocus.current) return;
    refocus.current = false;
    if (focusIsFree()) card.current?.querySelector<HTMLElement>(".b-tile__open")?.focus();
  }, [renaming]);

  if (renaming) {
    return (
      <RenameCard
        space={space}
        hero={space.isMain}
        onDone={async (name, returnFocus) => {
          if (name !== undefined && name !== title) {
            const renamed = await act(() => service.renameSpace(space.id, name), `${title} wasn’t renamed.`);
            if (!renamed) return false;
          }
          refocus.current = returnFocus;
          setRenaming(false);
          return true;
        }}
      />
    );
  }

  const archive = async () => {
    onArchiving(true);
    if (!(await act(() => service.setSpaceArchived(space.id, true), `${title} wasn’t archived.`))) {
      onArchiving(false);
      return;
    }
    toast.show({
      text: `Archived ${title}.`,
      action: {
        label: "Undo",
        onAction: () => {
          onRestoring(true);
          void act(() => service.setSpaceArchived(space.id, false), `${title} wasn’t restored.`).then((restored) => {
            if (!restored) onRestoring(false);
          });
        },
      },
    });
  };
  const items: MenuEntry[] = [
    { id: "open", label: "Open", onSelect: () => go(spacePlace(space.id)) },
    { id: "rename", label: "Rename…", onSelect: () => setRenaming(true) },
    ...(space.isMain ? [] : [{ id: "icon", label: "Change icon…", onSelect: () => changeSpaceIcon(space.id) }]),
    ...(space.isMain
      ? []
      : [
          {
            id: "pin",
            label: space.isPinned ? "Unpin" : "Pin",
            icon: "pin" as const,
            onSelect: () => void act(async () => void (await service.setSpacePinned(space.id, !space.isPinned)), `${title} wasn’t ${space.isPinned ? "unpinned" : "pinned"}.`),
          },
        ]),
    ...(space.isUnread
      ? [{ id: "read", label: "Mark as read", onSelect: () => void act(() => service.markSpaceRead(space.id), `${title} wasn’t marked read.`) }]
      : []),
    ...(space.isMain ? [] : (["separator", { id: "archive", label: "Archive", destructive: true, onSelect: () => void archive() }] as const)),
  ];
  const openMenu = () => card.current?.querySelector<HTMLButtonElement>(".b-menu-button")?.click();
  const waiting = needsYou(space);
  const asked = space.pendingRequests[0]?.title;
  return (
    <div
      ref={card}
      className="spaces__card"
      data-space-id={space.id}
      // Right-click, Shift-F10 or the context-menu key opens the card's menu.
      onContextMenu={(event) => {
        event.preventDefault();
        openMenu();
      }}
      onKeyDown={(event) => {
        if (event.key !== "ContextMenu" && !(event.shiftKey && event.key === "F10")) return;
        if (!(event.target as Element).classList.contains("b-tile__open")) return;
        event.preventDefault();
        openMenu();
      }}
    >
      <Tile
        title={title}
        unread={space.isUnread}
        {...(space.isMain
          ? { hero: true, kicker: "Main Space", face: <BotFace look={look} size={72} activity={activity(space.id)} /> }
          : {})}
        preview={
          waiting ? (
            <span className="spaces__waiting">
              Waiting on you{asked || space.preview ? `: ${asked ?? space.preview}` : ""}
            </span>
          ) : (
            space.preview || (space.isMain ? `Talk to ${botName} about anything.` : "Nothing here yet.")
          )
        }
        footer={
          <>
            {waiting && <Tag tone="needsYou">Needs you</Tag>}
            {space.status === "working" && <Tag tone="working">Working</Tag>}
            {space.isPinned && (
              <span className="spaces__pin" role="img" aria-label="Pinned">
                <Icon name="pin" size={13} />
              </span>
            )}
            {!space.isUnread && <time className="spaces__time" dateTime={space.updatedAt}>{shortTime(space.updatedAt, now)}</time>}
          </>
        }
        menu={<MenuButton label={`Actions for ${title}`} items={items} align="end" />}
        onOpen={() => go(spacePlace(space.id))}
        // Dragged into the rail or the sidebar's Pinned group, a Space is pinned where it lands (W26-F15).
        {...(space.isMain
          ? {}
          : {
              onDragStart: (event: DragEvent<HTMLButtonElement>) => {
                event.dataTransfer.setData(spaceDragType, space.id);
                event.dataTransfer.effectAllowed = "move";
              },
            })}
      />
    </div>
  );
}

/** A card while its name is edited: Return saves, Escape keeps the old name. */
function RenameCard(props: {
  readonly space: Space;
  readonly hero: boolean;
  /**
   * Undefined cancels. Resolves false to keep editing after a failure.
   * `returnFocus` is false when focus left the field, as with Tab or a click elsewhere.
   */
  readonly onDone: (name: string | undefined, returnFocus: boolean) => Promise<boolean>;
}): ReactNode {
  const { space, hero, onDone } = props;
  const [name, setName] = useState(displayTitle(space));
  const [saving, setSaving] = useState(false);
  const [failures, setFailures] = useState(0);
  const field = useRef<HTMLInputElement>(null);
  const finished = useRef(false);
  // On opening; and once a failed save gives the field back, unless the person has gone elsewhere (W9-F9).
  useEffect(() => {
    if (failures === 0) {
      field.current?.focus();
      field.current?.select();
    } else if (focusIsFree()) {
      field.current?.focus();
    }
  }, [failures]);
  const finish = async (value: string | undefined, returnFocus = true) => {
    if (finished.current || saving) return;
    const trimmed = value?.trim();
    // An empty name keeps the old one.
    const next = trimmed ? trimmed : undefined;
    setSaving(true);
    finished.current = true;
    const done = await onDone(next, returnFocus);
    if (!done) {
      finished.current = false;
      setSaving(false);
      // A save that began as focus left the field doesn't call it back.
      if (returnFocus) setFailures((count) => count + 1);
    }
  };
  return (
    <div className={hero ? "b-tile b-tile--hero spaces__rename" : "b-tile spaces__rename"}>
      <label className="spaces__rename-label" htmlFor={`rename-${space.id}`}>
        Rename {displayTitle(space)}
      </label>
      <input
        ref={field}
        id={`rename-${space.id}`}
        className="spaces__rename-field"
        value={name}
        disabled={saving}
        maxLength={120}
        onChange={(event) => setName(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter" && !event.nativeEvent.isComposing) {
            event.preventDefault();
            void finish(name);
          } else if (event.key === "Escape") {
            event.preventDefault();
            event.stopPropagation();
            void finish(undefined);
          }
        }}
        onBlur={() => void finish(name, false)}
      />
      <p className="spaces__rename-hint">Return to save · Esc to cancel</p>
    </div>
  );
}

/** "Archived · 2": opens a list where each archived Space can be opened or restored. */
function Archived(props: {
  readonly spaces: readonly Space[];
  /** True as a restore starts, false if it fails: focus follows the Space to its card. */
  readonly onRestoring: (spaceId: string, restoring: boolean) => void;
}): ReactNode {
  const { spaces, onRestoring } = props;
  const { service, go } = useShell();
  const act = useSpaceAction();
  const [open, setOpen] = useState(false);
  return (
    <div className="spaces__archived">
      <LinkButton quiet aria-expanded={open} aria-controls="archived-spaces" onClick={() => setOpen((value) => !value)}>
        Archived · {spaces.length}
        <Icon name={open ? "chevronDown" : "chevronRight"} size={12} />
      </LinkButton>
      {open && (
        <ul id="archived-spaces" className="spaces__archived-list" aria-label="Archived Spaces">
          {spaces.map((space) => (
            <li key={space.id}>
              <button type="button" className="spaces__archived-open" onClick={() => go(spacePlace(space.id))}>
                <b>{displayTitle(space)}</b>
                <span>{space.preview}</span>
              </button>
              <Button
                size="small"
                variant="ghost"
                aria-label={`Restore ${displayTitle(space)}`}
                onClick={() => {
                  onRestoring(space.id, true);
                  void act(() => service.setSpaceArchived(space.id, false), `${displayTitle(space)} wasn’t restored.`).then((restored) => {
                    if (!restored) onRestoring(space.id, false);
                  });
                }}
              >
                Restore
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

