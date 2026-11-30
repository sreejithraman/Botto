/**
 * The look picker: a bot's face, Surprise me, and its shape, colour and
 * texture choices (W20-D1's 26 shapes, 14 colours and 5 textures).
 *
 * First run (W8) shows it as a large step and holds the look until setup
 * saves it; the bot page (W12) shows it inline and saves each change. The
 * picker itself never saves. It hands every change to `onChange` as a whole
 * look v2: a pick has origin `chosen`, a roll `random`.
 *
 * Keyboard: Tab moves between Surprise me, the keep toggles, earlier looks
 * and the three choice groups. In a group, the arrow keys, Home and End move
 * focus, and Space or Return picks, so walking past a shape doesn't save it.
 */
import { type CSSProperties, type KeyboardEvent, type ReactNode, useId, useLayoutEffect, useRef, useState } from "react";

import type { BotLook, TextureId } from "../../contract/model.ts";
import {
  BotAvatar,
  catalogShape,
  chooseLook,
  type KeepParts,
  palette,
  placeholderLook,
  resolveLook,
  rollLook,
  shapes,
  textures,
} from "../avatar/index.ts";
import { Button } from "./Button.tsx";
import { BotFace } from "./BotFace.tsx";
import { cx } from "./cx.ts";

export interface LookPickerProps {
  /**
   * The look to show and edit: the bot's saved look, or first run's proposed
   * roll. Undefined shows the placeholder until the first pick or roll.
   */
  readonly look: BotLook | undefined;
  /** Every pick and every roll, as a whole look. The caller saves it now (bot page) or at setup (first run). */
  readonly onChange: (look: BotLook) => void;
  /** `step`: first run, a large face beside the choices. `inline` (default): the bot page, a smaller face above them. */
  readonly layout?: "step" | "inline";
  /** The bot's name, for the face's accessible name. */
  readonly botName?: string;
  /** A save is running: choices stay in place and focusable, but take no new pick until it ends. */
  readonly busy?: boolean;
  /** The level of the Shape, Colour and Texture headings, one below the host's own heading. Default 3. */
  readonly headingLevel?: 2 | 3 | 4;
  readonly className?: string;
}

type Part = keyof KeepParts;
const parts: readonly { readonly part: Part; readonly label: string }[] = [
  { part: "shape", label: "Shape" },
  { part: "color", label: "Colour" },
  { part: "texture", label: "Texture" },
];

/** How many earlier rolls stay offered. */
const historyLength = 6;

export function LookPicker(props: LookPickerProps): ReactNode {
  const { look, onChange, layout = "inline", busy = false, headingLevel = 3 } = props;
  const resolved = resolveLook(look);
  const shape = catalogShape(look?.shape);
  const [keep, setKeep] = useState<Required<KeepParts>>({ shape: false, color: false, texture: false });
  const [rolls, setRolls] = useState<readonly BotLook[]>([]);
  // A change replays the face's little celebration, as a new look arriving.
  const [changedAt, setChangedAt] = useState<number | undefined>(undefined);
  const ids = { shape: useId(), color: useId(), texture: useId(), keep: useId(), earlier: useId() };

  const change = (next: BotLook) => {
    if (busy) return;
    setChangedAt(Date.now());
    onChange(next);
  };
  const surprise = () => {
    if (busy) return;
    const next = rollLook({ ...(look ? { current: look } : {}), keep });
    setRolls((earlier) => [next, ...earlier.filter((roll) => !sameLook(roll, next))].slice(0, historyLength + 1));
    change(next);
  };
  const pick = (choice: { readonly shape?: string; readonly color?: string; readonly texture?: TextureId }) => change(chooseLook(look, choice));
  const earlier = rolls.filter((roll) => !look || !sameLook(roll, look)).slice(0, historyLength);
  const description = describeLook(look);

  return (
    <div className={cx("b-look", `b-look--${layout}`, busy && "is-busy", props.className)} aria-busy={busy || undefined}>
      <div className="b-look__stage">
        <BotFace
          look={look ?? placeholderLook}
          size={layout === "step" ? 168 : 112}
          halo={layout === "step"}
          activity={changedAt === undefined ? "idle" : "succeeded"}
          label={props.botName ? `${props.botName}: ${description.spoken}` : description.spoken}
          {...(changedAt === undefined ? {} : { activitySince: changedAt })}
        />
        <p className="b-look__caption" aria-live="polite">
          <span className="b-look__name">{description.shape}</span>
          <span className="b-look__detail">
            {description.color} · {description.texture}
          </span>
        </p>
        <Button variant="soft" icon="sparkle" onClick={surprise} aria-disabled={busy || undefined}>
          Surprise me
        </Button>
        <div className="b-look__keep" role="group" aria-labelledby={ids.keep}>
          <span id={ids.keep} className="b-look__label">
            Keep
          </span>
          {parts.map(({ part, label }) => (
            <button
              key={part}
              type="button"
              className="b-look__toggle"
              aria-pressed={keep[part]}
              aria-label={`Keep ${label.toLowerCase()}`}
              onClick={() => setKeep((current) => ({ ...current, [part]: !current[part] }))}
            >
              {label}
            </button>
          ))}
        </div>
        {earlier.length > 0 && (
          <div className="b-look__earlier" role="group" aria-labelledby={ids.earlier}>
            <span id={ids.earlier} className="b-look__label">
              Earlier
            </span>
            {earlier.map((roll) => (
              <button
                key={lookKey(roll)}
                type="button"
                className="b-look__history"
                aria-label={`Go back to ${describeLook(roll).spoken}`}
                aria-disabled={busy || undefined}
                onClick={() => change(roll)}
              >
                <BotAvatar look={roll} size={28} still />
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="b-look__choices">
        <ChoiceGroup level={headingLevel} id={ids.shape} label="Shape" className="b-look__shapes">
          {shapes.map((entry) => (
            <Choice
              key={entry.id}
              checked={look?.shape === entry.id}
              label={entry.name}
              className="b-look__shape"
              onPick={() => pick({ shape: entry.id })}
              busy={busy}
            >
              <BotAvatar
                look={{ v: 2, shape: entry.id, definition: entry.definition, color: resolved.color, texture: "flat" }}
                size={layout === "step" ? 40 : 34}
                still
              />
            </Choice>
          ))}
        </ChoiceGroup>

        <ChoiceGroup level={headingLevel} id={ids.color} label="Colour" className="b-look__colors" hint={shape ? `Ringed colours suit the ${shape.name.toLowerCase()}.` : undefined}>
          {palette.map((entry) => {
            const suited = shape?.colors.includes(entry.id) ?? false;
            return (
              <Choice
                key={entry.id}
                checked={resolved.color === entry.hex}
                label={suited && shape ? `${entry.name}, suits the ${shape.name.toLowerCase()}` : entry.name}
                className={cx("b-look__swatch", suited && "is-suited")}
                style={{ "--swatch": entry.hex } as CSSProperties}
                onPick={() => pick({ color: entry.hex })}
                busy={busy}
              />
            );
          })}
        </ChoiceGroup>

        <ChoiceGroup level={headingLevel} id={ids.texture} label="Texture" className="b-look__textures">
          {textures.map((entry) => (
            <Choice
              key={entry.id}
              checked={resolved.texture === entry.id}
              label={entry.name}
              className="b-look__texture"
              onPick={() => pick({ texture: entry.id })}
              busy={busy}
              showLabel
            >
              <BotAvatar
                look={{ v: 2, shape: look?.shape ?? "bot", definition: resolved.definition, color: resolved.color, texture: entry.id }}
                size={48}
                still
              />
            </Choice>
          ))}
        </ChoiceGroup>
      </div>
    </div>
  );
}

/** A labelled radio group whose arrow keys move focus without picking. */
function ChoiceGroup(props: {
  readonly level: 2 | 3 | 4;
  readonly id: string;
  readonly label: string;
  readonly hint?: string | undefined;
  readonly className: string;
  readonly children: ReactNode;
}): ReactNode {
  const Heading = `h${props.level}` as const;
  const group = useRef<HTMLDivElement>(null);
  // Roving focus: one Tab stop per group, at the focused choice, else the checked one, else the first.
  // Only this effect and moveFocus set tabIndex, so React never holds a stale value.
  useLayoutEffect(() => {
    const items = radios(group.current);
    const stop = items.find((item) => item === document.activeElement) ?? items.find((item) => item.getAttribute("aria-checked") === "true") ?? items[0];
    for (const item of items) item.tabIndex = item === stop ? 0 : -1;
  });
  return (
    <section className="b-look__group">
      <Heading id={props.id} className="b-look__label">
        {props.label}
      </Heading>
      <div ref={group} role="radiogroup" aria-labelledby={props.id} className={props.className} onKeyDown={moveFocus}>
        {props.children}
      </div>
      {props.hint && <p className="b-look__hint">{props.hint}</p>}
    </section>
  );
}

function Choice(props: {
  readonly checked: boolean;
  readonly label: string;
  readonly className: string;
  readonly onPick: () => void;
  readonly busy: boolean;
  readonly showLabel?: boolean;
  readonly style?: CSSProperties;
  readonly children?: ReactNode;
}): ReactNode {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={props.checked}
      aria-label={props.showLabel ? undefined : props.label}
      title={props.showLabel ? undefined : props.label}
      aria-disabled={props.busy || undefined}
      className={props.className}
      style={props.style}
      onClick={props.onPick}
    >
      {props.children && <span aria-hidden="true">{props.children}</span>}
      {props.showLabel && <span className="b-look__choice-name">{props.label}</span>}
    </button>
  );
}

/** Arrow keys, Home and End within a group, wrapping rows by what's drawn on screen. */
function moveFocus(event: KeyboardEvent<HTMLElement>): void {
  const items = radios(event.currentTarget);
  const index = items.indexOf(document.activeElement as HTMLElement);
  if (index < 0) return;
  const top = items[0]!.offsetTop;
  const columns = Math.max(1, items.findIndex((item) => item.offsetTop !== top) === -1 ? items.length : items.findIndex((item) => item.offsetTop !== top));
  const target = (() => {
    switch (event.key) {
      case "ArrowRight":
        return Math.min(items.length - 1, index + 1);
      case "ArrowLeft":
        return Math.max(0, index - 1);
      case "ArrowDown":
        return index + columns < items.length ? index + columns : index;
      case "ArrowUp":
        return index - columns >= 0 ? index - columns : index;
      case "Home":
        return 0;
      case "End":
        return items.length - 1;
      default:
        return undefined;
    }
  })();
  if (target === undefined) return;
  event.preventDefault();
  for (const item of items) item.tabIndex = -1;
  items[target]!.tabIndex = 0;
  items[target]!.focus();
}

function radios(group: HTMLElement | null): HTMLElement[] {
  return group ? [...group.querySelectorAll<HTMLElement>('[role="radio"]')] : [];
}

/** The look in words: what the caption shows and what a screen reader hears. */
export function describeLook(look: BotLook | undefined): {
  readonly shape: string;
  readonly color: string;
  readonly texture: string;
  readonly spoken: string;
} {
  const resolved = resolveLook(look);
  const shape = catalogShape(look?.shape)?.name ?? (look ? resolved.definition.name : "No look yet");
  const color = palette.find((entry) => entry.hex === resolved.color)?.name ?? "Custom colour";
  const texture = textures.find((entry) => entry.id === resolved.texture)?.name ?? "Flat";
  return { shape, color, texture, spoken: `${shape}, ${color}, ${texture}` };
}

function lookKey(look: BotLook): string {
  return `${look.shape}|${look.color}|${look.texture}`;
}

function sameLook(a: BotLook, b: BotLook): boolean {
  return lookKey(a) === lookKey(b);
}
