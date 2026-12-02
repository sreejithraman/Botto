/**
 * Change icon: Redraw, Describe it…, Use first letter, a tile colour and Pick
 * a glyph, as the native picker offers them. Each choice saves at
 * once, through `redrawSpaceIcon` or `setSpaceIcon`; Done closes. One change
 * runs at a time. The icon shown follows the service, so a change made on
 * another device shows here too.
 */
import { type CSSProperties, type FormEvent, type KeyboardEvent, type ReactNode, useEffect, useId, useRef, useState } from "react";

import type { Space, SpaceIcon } from "@botto/core/contract";
import { type BottoService, BottoServiceError } from "@botto/core/contract";
import { displayTitle } from "@botto/core/domain";
import { derivedTileColor, readSpaceIcon, spaceTileColors, tileColorMatching, type SpaceTileColor } from "@botto/core/domain";
import { Beads, Button, IconButton } from "./Button.tsx";
import { cx } from "./cx.ts";
import { TextField } from "./Field.tsx";
import { Sheet } from "./Sheet.tsx";
import { catalogGlyphOf, SpaceIconMark, SpaceIconTile, spaceGlyphs } from "./SpaceIcon.tsx";

export interface SpaceIconPickerProps {
  readonly service: BottoService;
  /** The Space whose icon changes, as the snapshot has it now; undefined once it's gone. */
  readonly space: Space | undefined;
  readonly open: boolean;
  readonly onClose: () => void;
  readonly botName: string;
}

const graphemes = new Intl.Segmenter(undefined, { granularity: "grapheme" });
const descriptionLimit = 200;
const promptCodeUnitLimit = 1000;

function boundDescription(text: string): string {
  let count = 0;
  // Follow the native character limit and the Desktop service's code-unit bound.
  for (const { index, segment } of graphemes.segment(text)) {
    if (count === descriptionLimit || index + segment.length > promptCodeUnitLimit) return text.slice(0, index);
    count += 1;
  }
  return text;
}

/** The optional description sent to the drawing service. */
export function iconDescription(text: string): string | undefined {
  return boundDescription(text.trim()).trimEnd() || undefined;
}

/** What the picker is waiting on. Only one change runs at a time. */
type Pending =
  /** A glyph or colour save: the tile shows it until the service confirms. */
  | { readonly kind: "icon"; readonly icon: SpaceIcon; readonly source: "colors" | "glyphs" }
  /** The first letter: the tile shows it until the service confirms. */
  | { readonly kind: "letter" }
  /**
   * A new drawing: the tile keeps the current icon or letter until the drawing arrives.
   * `described` when it came from Describe it…, whose words are spent once it's drawn.
   */
  | { readonly kind: "redraw"; readonly description?: string | undefined; readonly described?: boolean };

interface Problem {
  readonly message: string;
  /** The change to try again; absent when it may already have happened (ADR 0005). */
  readonly retry?: Pending;
}

function iconStatus(pending: Pending | undefined, icon: SpaceIcon | undefined, botName: string): string {
  if (pending?.kind === "redraw") return `${botName} is drawing a new icon…`;
  if (pending) return "Saving…";
  if (icon?.origin === "chosen") return "Chosen by you";
  if (icon?.origin === "auto") return `Drawn by ${botName}`;
  return "Shows its first letter";
}

function problemOf(change: Pending, failure: unknown, botName: string): Problem {
  if (BottoServiceError.is(failure, "uncertain")) {
    return {
      message: change.kind === "redraw"
        ? `${botName}’s drawing may still arrive. Check the icon before redrawing.`
        : "That change may not have saved. Check the icon before changing it again.",
    };
  }
  const detail = failure instanceof Error && failure.message ? ` ${failure.message}` : "";
  const lead = change.kind === "redraw" ? `${botName} couldn’t draw a new icon.` : change.kind === "letter" ? "The first letter wasn’t saved." : "The icon wasn’t changed.";
  return { message: `${lead}${detail}`, retry: change };
}

function SpaceIconChangeNotice({ problem, onRetry, onDismiss }: {
  readonly problem: Problem;
  readonly onRetry: (change: Pending) => void;
  readonly onDismiss: () => void;
}): ReactNode {
  const { message, retry } = problem;
  return (
    <div className="b-icon-picker__error" role="alert">
      <span>{message}</span>
      <div className="b-icon-picker__error-actions">
        {retry && (
          <Button size="small" variant="ghost" onClick={() => onRetry(retry)}>
            Try again
          </Button>
        )}
        <IconButton icon="close" label="Dismiss" size="small" onClick={onDismiss} />
      </div>
    </div>
  );
}

/** Arrow keys, Home and End move between a group's buttons; Tab leaves the group. */
function moveWithin(event: KeyboardEvent<HTMLElement>): void {
  const buttons = [...event.currentTarget.querySelectorAll<HTMLButtonElement>("button")];
  const at = buttons.indexOf(document.activeElement as HTMLButtonElement);
  if (at < 0) return;
  // A row is every button level with the first.
  const columns = Math.max(1, buttons.filter((button) => button.offsetTop === buttons[0]!.offsetTop).length);
  const step: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -columns, ArrowDown: columns };
  const target =
    event.key === "Home" ? 0 : event.key === "End" ? buttons.length - 1 : step[event.key] !== undefined ? at + step[event.key]! : undefined;
  if (target === undefined) return;
  event.preventDefault();
  buttons[target]?.focus();
}

export function SpaceIconPicker(props: SpaceIconPickerProps): ReactNode {
  const { service, space, open, onClose, botName } = props;
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Change icon"
      className="b-icon-picker"
      actions={
        <Button variant="primary" onClick={onClose}>
          Done
        </Button>
      }
    >
      {space ? (
        <SpaceIconChoices key={space.id} service={service} space={space} botName={botName} />
      ) : (
        <p className="b-icon-picker__gone">This Space is gone.</p>
      )}
    </Sheet>
  );
}

function SpaceIconChoices({ service, space, botName }: {
  readonly service: BottoService;
  readonly space: Space;
  readonly botName: string;
}): ReactNode {
  // A colour picked while the Space still shows its letter, kept for the glyph picked next.
  const [pendingColor, setPendingColor] = useState<SpaceTileColor["hex"]>();
  const [pending, setPending] = useState<Pending>();
  const [problem, setProblem] = useState<Problem>();
  const [describing, setDescribing] = useState(false);
  // The person's words for the next drawing. They stay after a failure, so a retry needs no retyping.
  const [words, setWords] = useState("");
  const glyphHeading = useId();
  const describeButton = useRef<HTMLButtonElement>(null);
  const describeForm = useRef<HTMLFormElement>(null);
  const redrawButton = useRef<HTMLButtonElement>(null);
  const drawButton = useRef<HTMLButtonElement>(null);
  const letterButton = useRef<HTMLButtonElement>(null);
  const body = useRef<HTMLDivElement>(null);
  // A change that finishes after this picker closed, or moved to another Space, changes nothing here.
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  // Each group is one Tab stop: the button last focused, or the selected one.
  const [colorFocus, setColorFocus] = useState<string>();
  const [glyphFocus, setGlyphFocus] = useState<string>();
  const shown = pending?.kind === "icon" ? pending.icon : pending?.kind === "letter" ? undefined : readSpaceIcon(space.icon);
  const letterColor = pending?.kind === "letter" ? undefined : pendingColor;
  const color = shown?.color ?? letterColor ?? derivedTileColor(space.id).hex;
  const selectedColor = tileColorMatching(color);
  const chosenGlyph = shown?.origin === "chosen" ? catalogGlyphOf(shown.svg) : undefined;
  const disabled = pending !== undefined || undefined;

  const run = (change: Pending) => {
    if (pending) return;
    setPending(change);
    setProblem(undefined);
    const operation =
      change.kind === "redraw"
        ? service.redrawSpaceIcon(space.id, change.description)
        : service.setSpaceIcon(space.id, change.kind === "icon" ? change.icon : null);
    operation
      .then(() => {
        if (!alive.current) return;
        setPendingColor(undefined);
        if (change.kind === "redraw" && change.described) {
          // The words are spent: the field closes, and focus inside it goes back to the button that opened it.
          if (describeForm.current?.contains(document.activeElement)) describeButton.current?.focus();
          setWords("");
          setDescribing(false);
        }
      })
      .catch((failure: unknown) => {
        if (alive.current) setProblem(problemOf(change, failure, botName));
      })
      .finally(() => {
        if (alive.current) setPending(undefined);
      });
  };
  const pickColor = (hex: SpaceTileColor["hex"]) => {
    if (pending) return;
    // A saved icon takes the colour now; a letter keeps it here for the glyph picked next.
    if (!shown) setPendingColor(hex);
    else if (shown.color.toUpperCase() !== hex) run({ kind: "icon", icon: { svg: shown.svg, color: hex, origin: "chosen" }, source: "colors" });
  };
  const toggleDescribing = () => {
    if (pending) return;
    setDescribing(!describing);
  };
  const redrawDescribed = () => run({ kind: "redraw", description: iconDescription(words), described: true });
  // Try again leaves the notice it sits in, so focus moves to the control that started the change.
  const retry = (change: Pending) => {
    if (change.kind === "redraw" && change.described) {
      (drawButton.current ?? describeButton.current)?.focus();
      redrawDescribed();
      return;
    }
    const control =
      change.kind === "redraw"
        ? redrawButton.current
        : change.kind === "letter"
          ? letterButton.current
          : body.current?.querySelector<HTMLButtonElement>(`.b-icon-picker__${change.source} button[tabindex='0']`);
    control?.focus();
    run(change);
  };
  const drawDescribed = (event: FormEvent) => {
    event.preventDefault();
    redrawDescribed();
  };

  const title = displayTitle(space);
  const colorStop = colorFocus ?? selectedColor?.id ?? spaceTileColors[0].id;
  const glyphStop = glyphFocus ?? chosenGlyph?.id ?? spaceGlyphs[0]?.id;
  return (
    <div ref={body} className="b-icon-picker__body">
      <div className="b-icon-picker__preview">
        <SpaceIconTile spaceId={space.id} title={title} icon={shown} size={48} color={letterColor} />
        <div className="b-icon-picker__about">
          <strong className="b-icon-picker__name">{title}</strong>
          <span className="b-icon-picker__status" role="status">
            {iconStatus(pending, shown, botName)}
          </span>
        </div>
        {pending && <Beads className="b-icon-picker__progress" />}
      </div>
      <div className="b-icon-picker__actions">
        <Button
          ref={redrawButton}
          size="small"
          icon="sparkle"
          aria-disabled={disabled}
          title={`Ask ${botName} for a new drawing`}
          onClick={() => run({ kind: "redraw" })}
        >
          Redraw
        </Button>
        <Button
          ref={describeButton}
          size="small"
          icon="compose"
          aria-expanded={describing}
          aria-disabled={disabled}
          onClick={toggleDescribing}
        >
          Describe it…
        </Button>
        <Button
          ref={letterButton}
          size="small"
          aria-disabled={disabled}
          title="Show the Space’s first letter, and keep new drawings from replacing it"
          onClick={() => run({ kind: "letter" })}
        >
          Use first letter
        </Button>
      </div>
      {describing && (
        <form ref={describeForm} className="b-icon-picker__describe" onSubmit={drawDescribed}>
          <TextField
            // Opened from Describe it…, so the words go straight in.
            autoFocus
            label="Describe the icon"
            labelHidden
            placeholder="A few words, like “a red bicycle”"
            value={words}
            readOnly={pending !== undefined}
            onChange={(event) => setWords(boundDescription(event.currentTarget.value))}
          />
          <Button
            ref={drawButton}
            type="submit"
            variant="primary"
            aria-disabled={disabled}
          >
            Draw
          </Button>
        </form>
      )}
      {problem && <SpaceIconChangeNotice problem={problem} onRetry={retry} onDismiss={() => setProblem(undefined)} />}
      <div className="b-icon-picker__colors" role="group" aria-label="Tile colour" onKeyDown={moveWithin}>
        {spaceTileColors.map((tile) => (
          <button
            key={tile.id}
            type="button"
            className={cx("b-icon-picker__color", tile === selectedColor && "is-selected")}
            style={{ "--tile": tile.hex } as CSSProperties}
            aria-label={tile.name}
            aria-pressed={tile === selectedColor}
            aria-disabled={disabled}
            tabIndex={tile.id === colorStop ? 0 : -1}
            data-color={tile.id}
            onFocus={() => setColorFocus(tile.id)}
            onClick={() => pickColor(tile.hex)}
          />
        ))}
      </div>
      <h3 className="b-icon-picker__label" id={glyphHeading}>
        Pick a glyph
      </h3>
      <div className="b-icon-picker__glyphs" role="group" aria-labelledby={glyphHeading} onKeyDown={moveWithin}>
        {spaceGlyphs.map((glyph) => {
          const selected = glyph === chosenGlyph;
          return (
            <button
              key={glyph.id}
              type="button"
              className={cx("b-icon-picker__glyph", selected && "is-selected")}
              aria-label={glyph.label}
              aria-pressed={selected}
              aria-disabled={disabled}
              title={glyph.label}
              tabIndex={glyph.id === glyphStop ? 0 : -1}
              data-glyph={glyph.id}
              onFocus={() => setGlyphFocus(glyph.id)}
              onClick={() => {
                if (!selected) run({ kind: "icon", icon: { svg: glyph.svg, color, origin: "chosen" }, source: "glyphs" });
              }}
            >
              <SpaceIconMark svg={glyph.svg} size={22} />
            </button>
          );
        })}
      </div>
    </div>
  );
}
