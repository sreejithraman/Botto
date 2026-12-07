import type { ServiceSnapshot } from "@botto/core/contract";
import { Storage } from "expo-sqlite/kv-store";

type WorkspaceDirectory = Pick<ServiceSnapshot, "spaces" | "bot">;
const key = (scope: string) => `space-directory:${scope}`;

// The directory gives the offline shell enough information to mount its cached
// readers. Connection state and live conversation handles never go on disk.
export const workspaceDirectory = {
  load(scope: string): WorkspaceDirectory | undefined {
    try {
      const stored = Storage.getItemSync(key(scope));
      if (stored === null) return undefined;
      const directory: (WorkspaceDirectory & { version: number }) | null = JSON.parse(stored);
      if (directory?.version === 1 && Array.isArray(directory.spaces) && directory.spaces.every((space) =>
        typeof space?.id === "string" && typeof space.title === "string" && Array.isArray(space.pendingRequests))) {
        return { spaces: directory.spaces, bot: directory.bot };
      }
    } catch {
      // Start without the cache if it cannot be read.
    }
  },

  save(scope: string, { spaces, bot }: WorkspaceDirectory) {
    try {
      Storage.setItemSync(key(scope), JSON.stringify({ version: 1, bot,
        spaces: spaces.map(({ isDrawingIcon: _, ...space }) => space),
      }));
    } catch {
      // A cache write does not affect the live directory.
    }
  },

  forget(scope: string) {
    try { Storage.removeItemSync(key(scope)); } catch { /* The retired pairing no longer reads this scope. */ }
  },
};
