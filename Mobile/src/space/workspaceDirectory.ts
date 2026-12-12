import type { ServiceSnapshot } from "@botto/core/contract";
import { Storage } from "expo-sqlite/kv-store";

type WorkspaceDirectory = Pick<ServiceSnapshot, "spaces" | "bot">;
const key = "space-directory";
let activeScope: string | undefined;

// The directory gives the offline shell enough information to mount its cached
// readers. Connection state and live conversation handles never go on disk.
export const workspaceDirectory = {
  setActiveScope(scope: string | undefined) {
    activeScope = scope;
  },

  isActive(scope: string) {
    return scope === activeScope;
  },

  // A corrupt credential can still have a readable offline directory.
  storedScope(): string | undefined {
    try {
      const stored = Storage.getItemSync(key);
      if (!stored) return undefined;
      const directory = JSON.parse(stored);
      if (directory?.version === 1 && typeof directory.scope === "string") return directory.scope;
    } catch {
      // No identifiable owner. Never clear unrelated scopes.
    }
  },

  load(scope: string): WorkspaceDirectory | undefined {
    try {
      const stored = Storage.getItemSync(key);
      if (stored === null) return undefined;
      const directory: (WorkspaceDirectory & { version: number; scope: string }) | null = JSON.parse(stored);
      if (directory?.version === 1 && directory.scope === scope && Array.isArray(directory.spaces) && directory.spaces.every((space) =>
        typeof space?.id === "string" && typeof space.title === "string" && Array.isArray(space.pendingRequests))) {
        return { spaces: directory.spaces, bot: directory.bot };
      }
    } catch {
      // Start without the cache if it cannot be read.
    }
  },

  save(scope: string, { spaces, bot }: WorkspaceDirectory) {
    if (activeScope !== scope) return;
    try {
      Storage.setItemSync(key, JSON.stringify({ version: 1, scope, bot,
        spaces: spaces.map(({ isDrawingIcon: _, ...space }) => space),
      }));
    } catch {
      // A cache write does not affect the live directory.
    }
  },

  forget() {
    try { Storage.removeItemSync(key); } catch { /* The retired pairing no longer reads this scope. */ }
  },
};
