import { BottoServiceError, type BottoService, type SpaceIcon } from "@botto/core/contract";
import type { SpaceTileColor } from "@botto/core/domain";

export type IconChange =
  | { readonly kind: "save"; readonly icon: SpaceIcon | null }
  | { readonly kind: "draw"; readonly description?: string; readonly stagedColor?: SpaceTileColor["hex"] };

type IconOperation =
  | { readonly state: "pending"; readonly change: IconChange }
  | { readonly state: "failed"; readonly change: IconChange; readonly message: string; readonly retryable: boolean };

/** Pending work belongs to a workspace and Space, rather than a picker presentation. */
export function createSpaceIconChanges(service: BottoService) {
  const changes = new Map<string, IconOperation>();
  const listeners = new Set<() => void>();
  const notify = () => listeners.forEach((listener) => listener());

  return {
    current: (id: string) => changes.get(id),
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    reset() {
      changes.clear();
      notify();
    },
    dismiss(id: string) {
      if (changes.get(id)?.state === "failed" && changes.delete(id)) notify();
    },
    async run(id: string, change: IconChange) {
      if (changes.get(id)?.state === "pending") return;
      const operation: IconOperation = { state: "pending", change };
      changes.set(id, operation);
      notify();
      try {
        if (change.kind === "draw") await service.redrawSpaceIcon(id, change.description || undefined, change.stagedColor);
        else await service.setSpaceIcon(id, change.icon);
        if (changes.get(id) === operation) changes.delete(id);
      } catch (problem) {
        if (changes.get(id) !== operation) return;
        const drawing = change.kind === "draw";
        const uncertain = BottoServiceError.is(problem, "uncertain");
        const hint = drawing ? "The drawing may still arrive. Check the icon before redrawing."
          : "That change may not have saved. Check the icon before changing it again.";
        changes.set(id, {
          state: "failed",
          change,
          retryable: !uncertain,
          message: uncertain ? hint : problem instanceof BottoServiceError ? problem.message
            : drawing ? "Couldn’t draw a Space icon." : "Couldn’t save this Space icon.",
        });
      }
      notify();
    },
  };
}
