/**
 * First run's look: an unsaved roll (W21-D2: a fresh bot keeps no saved look
 * until setup), changed with W22's picker, and saved only by `setUpBot`.
 */
import type { BotLook } from "../../../../contract/model.ts";
import type { BottoService } from "../../../../contract/service.ts";
import { rollLook } from "../../../../ui/avatar/index.ts";

export { LookPicker } from "../../../../ui/components/index.ts";

/** A look first run proposes and the person changes. Nothing saves it but setup. */
export type ProposedLook = BotLook;

/** An unsaved roll: what a new bot looks like until the person picks. */
export function proposeLook(): ProposedLook {
  return rollLook();
}

/** What `setUpBot` saves for a name and a proposed look. */
export function setupInput(name: string, look: ProposedLook): Parameters<BottoService["setUpBot"]>[0] {
  return { name, look };
}
