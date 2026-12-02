import type { AttachmentUploadOptions } from "@botto/core/contract";

export function attachmentUploadFixture(mode: string | undefined) {
  if (mode === "1") return () => new Promise<void>((resolve) => setTimeout(resolve, 8_000));
  if (mode !== "photos") return;

  let uploads = 0;
  return async (signal: AttachmentUploadOptions["signal"]) => {
    // The replay cancels the first file, keeps the second, then cancels the next batch.
    if (++uploads === 2 || !signal || signal.aborted) return;
    await new Promise<void>((resolve) => {
      const release = () => {
        signal.removeEventListener("abort", release);
        resolve();
      };
      signal.addEventListener("abort", release);
    });
  };
}
