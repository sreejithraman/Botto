import type { BotLook } from "@botto/core/contract";
import { rollLook } from "@botto/core/domain";
import { useState } from "react";

/** Owns the proposal and local picks until setup submits the name and look together. */
export function useFirstRunLook(saved: BotLook | undefined) {
  const [proposed] = useState(() => rollLook());
  const [picked, pick] = useState<BotLook>();
  return { look: picked ?? saved ?? proposed, pick };
}
