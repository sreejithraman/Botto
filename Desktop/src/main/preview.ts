import type { PreviewRequest } from "../contract/bridge.ts";
import { BottoServiceError } from "../contract/service.ts";

/** Shows a file in an isolated preview window (ADR 0004). */
export interface PreviewHost {
  open(request: PreviewRequest): Promise<void>;
}

/** Refuses every preview until the isolated preview window exists. */
export const unavailablePreviewHost: PreviewHost = {
  open: async () => {
    throw new BottoServiceError({ code: "unavailable", message: "Previews aren't available in this build yet." });
  },
};
