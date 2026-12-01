/**
 * Change icon: a tile colour and Pick a glyph, as BottoCore's
 * `SpaceIconPicker` offers them. Each choice saves at once through
 * `setSpaceIcon`; Done closes. The icon shown follows the service, so a change
 * made on another device shows here too.
 *
 * Pip's drawing controls (W49's Redraw and Describe it) belong to the drawing
 * layer: they arrive through `drawControls`, under the preview.
 */
import { type CSSProperties, type KeyboardEvent, type ReactNode, useEffect, useId, useState } from "react";

import type { Space, SpaceIcon } from "../../contract/model.ts";
import { type BottoService, BottoServiceError } from "../../contract/service.ts";
import { displayTitle } from "../../core/shelf.ts";
import { Button, IconButton } from "./Button.tsx";
import { cx } from "./cx.ts";
import { Sheet } from "./Sheet.tsx";
import { catalogGlyphOf, derivedTileColor, SpaceIconMark, SpaceIconTile, spaceGlyphs, spaceTileColors, tileColorMatching } from "./SpaceIcon.tsx";

export interface SpaceIconPickerProps {
  readonly service: BottoService;
  /** The Space whose icon changes, as the snapshot has it now; undefined once it's gone. */
  readonly space: Space | undefined;
  readonly open: boolean;
  readonly onClose: () => void;
  readonly botName: string;
  /** Pip's drawing controls for this Space (W49), shown under the preview. */
  readonly drawControls?: ReactNode;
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
  buttons[Math.min(Math.max(target, 0), buttons.length - 1)]!.focus();
}

export function SpaceIconPicker(props: SpaceIconPickerProps): ReactNode {
  const { service, space, open, onClose, botName, drawControls } = props;
  // A colour picked while the Space still shows its letter, kept for the glyph picked next.
  const [pendingColor, setPendingColor] = useState<string>();
  // The icon being saved, shown until the service has it.
  const [saving, setSaving] = useState<SpaceIcon>();
  const [error, setError] = useState<string>();
  const glyphHeading = useId();
  // Each group is one Tab stop: the button last focused, or the selected one.
  const [colorFocus, setColorFocus] = useState<string>();
  const [glyphFocus, setGlyphFocus] = useState<string>();
  const saved = space?.icon;
  // A saved icon, from here or another device, replaces a colour chosen for the letter.
  useEffect(() => setPendingColor(undefined), [saved?.svg, saved?.color]);
  useEffect(() => {
    if (open) return;
    setPendingColor(undefined);
    setError(undefined);
    setColorFocus(undefined);
    setGlyphFocus(undefined);
  }, [open]);

  const shown = saving ?? saved;
  const color = pendingColor ?? shown?.color ?? (space ? derivedTileColor(space.id).hex : spaceTileColors[0].hex);
  const selectedColor = tileColorMatching(color);
  const chosenGlyph = shown?.origin === "chosen" ? catalogGlyphOf(shown.svg) : undefined;
  const status =
    shown?.origin === "chosen" ? "Chosen by you" : shown?.origin === "auto" ? `Drawn by ${botName}` : "Shows its first letter until it has an icon";

  const save = (icon: SpaceIcon) => {
    if (!space || saving) return;
    setSaving(icon);
    setError(undefined);
    service
      .setSpaceIcon(space.id, icon)
      .catch((failure: unknown) => {
        setError(
          BottoServiceError.is(failure, "uncertain")
            ? "That change may not have saved. Check the icon before changing it again."
            : `The icon wasn’t changed.${failure instanceof Error && failure.message ? ` ${failure.message}` : ""}`,
        );
      })
      .finally(() => setSaving(undefined));
  };
  const pickColor = (hex: string) => {
    if (saving) return;
    // A saved icon takes the colour now; a letter keeps it here for the glyph picked next.
    if (!shown) setPendingColor(hex);
    else if (shown.color.toUpperCase() !== hex) save({ svg: shown.svg, color: hex, origin: "chosen" });
  };

  const title = space ? displayTitle(space) : "";
  const colorStop = colorFocus ?? selectedColor?.id ?? spaceTileColors[0].id;
  const glyphStop = glyphFocus ?? chosenGlyph?.id ?? spaceGlyphs[0]?.id;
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
      {!space ? (
        <p className="b-icon-picker__gone">This Space is gone.</p>
      ) : (
        <div className="b-icon-picker__body" aria-busy={saving ? true : undefined}>
          <div className="b-icon-picker__preview">
            <SpaceIconTile spaceId={space.id} title={title} icon={shown} size={48} color={color} />
            <div className="b-icon-picker__about">
              <strong className="b-icon-picker__name">{title}</strong>
              <span className="b-icon-picker__status">{saving ? "Saving…" : status}</span>
            </div>
          </div>
          {drawControls}
          {error && (
            <div className="b-icon-picker__error" role="alert">
              <span>{error}</span>
              <IconButton icon="close" label="Dismiss" size="small" onClick={() => setError(undefined)} />
            </div>
          )}
          <div className="b-icon-picker__colors" role="group" aria-label="Tile colour" onKeyDown={moveWithin}>
            {spaceTileColors.map((tile) => (
              <button
                key={tile.id}
                type="button"
                className={cx("b-icon-picker__color", tile === selectedColor && "is-selected")}
                style={{ "--tile": tile.hex } as CSSProperties}
                aria-label={tile.name}
                aria-pressed={tile === selectedColor}
                aria-disabled={saving ? true : undefined}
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
                  aria-disabled={saving ? true : undefined}
                  title={glyph.label}
                  tabIndex={glyph.id === glyphStop ? 0 : -1}
                  data-glyph={glyph.id}
                  onFocus={() => setGlyphFocus(glyph.id)}
                  onClick={() => {
                    if (!selected) save({ svg: glyph.svg, color, origin: "chosen" });
                  }}
                >
                  <SpaceIconMark svg={glyph.svg} size={22} />
                </button>
              );
            })}
          </div>
        </div>
      )}
    </Sheet>
  );
}
