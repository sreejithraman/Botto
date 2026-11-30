/**
 * The one seam where W22's look picker and look v2 plug into first run.
 *
 * Until W22 lands, a placeholder with `LookPicker`'s props stands in: the
 * face and Surprise me over main's avatar catalog. When it lands, this file
 * becomes: `ProposedLook` is the contract's `BotLook`, `proposeLook` is
 * `rollLook()`, `faceOf` is the identity, `setupInput` sends `{ name, look }`,
 * and `LookPicker` is re-exported from `ui/components`.
 */
import type { ReactNode } from "react";

import type { AvatarShape } from "../../../../contract/model.ts";
import type { BottoService } from "../../../../contract/service.ts";
import { catalog, type BotLook as FaceLook } from "../../../../ui/avatar/index.ts";
import { BotFace, Button, cx } from "../../../../ui/components/index.ts";

/** A look first run proposes and the person changes. Nothing saves it but setup. */
export type ProposedLook = FaceLook;

/** An unsaved roll: what a new bot looks like until the person picks. */
export function proposeLook(current?: ProposedLook): ProposedLook {
  const others = catalog.filter((entry) => entry.id !== current?.definition);
  const entry = others[Math.floor(Math.random() * others.length)] ?? catalog[0];
  return { definition: entry?.id ?? "mug", ...(entry ? { color: entry.color } : {}), material: "fluffy" };
}

/** The look to draw. */
export function faceOf(look: ProposedLook): FaceLook {
  return look;
}

/** What `setUpBot` saves for a name and a proposed look. */
export function setupInput(name: string, look: ProposedLook): Parameters<BottoService["setUpBot"]>[0] {
  const shape = (typeof look.definition === "string" ? look.definition : look.definition.id) as AvatarShape;
  return { name, face: { shape, color: look.color ?? "#ff6a1a" } };
}

/** W22's `LookPickerProps`. */
export interface LookPickerProps {
  readonly look: ProposedLook | undefined;
  readonly onChange: (look: ProposedLook) => void;
  readonly layout?: "step" | "inline";
  readonly botName?: string;
  readonly busy?: boolean;
  readonly headingLevel?: 2 | 3 | 4;
  readonly className?: string;
}

/** Placeholder for W22's picker: the face and Surprise me. */
export function LookPicker(props: LookPickerProps): ReactNode {
  const { look, onChange, botName, busy = false, className } = props;
  const shown = look ?? proposeLook();
  return (
    <div className={cx("first-run__picker", className)}>
      <BotFace look={faceOf(shown)} size={150} halo label={`${botName ?? "Your bot"}’s face`} />
      <Button variant="soft" icon="sparkle" disabled={busy} onClick={() => onChange(proposeLook(shown))}>
        Surprise me
      </Button>
    </div>
  );
}
