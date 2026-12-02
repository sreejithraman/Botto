import type { RequestSignal } from "../platform.ts";
import { attachmentLimits } from "./model.ts";
import { BottoServiceError } from "./service.ts";

const imageTypes = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"]);

/** The engine treats other MIME types, including other image formats, as files. */
export function attachmentUploadType(mimeType: string): "image" | "file" {
  return imageTypes.has(mimeType.toLowerCase()) ? "image" : "file";
}

export function attachmentByteLimit(mimeType: string): number {
  return attachmentUploadType(mimeType) === "image" ? attachmentLimits.imageBytes : attachmentLimits.fileBytes;
}

export function attachmentUploadIssue(name: string, mimeType: string, bytes: number): string | undefined {
  if (bytes <= 0 || !name || name.length > 255 || !mimeType || mimeType.length > 100) {
    return `${name || "That file"} can't be attached.`;
  }
  if (bytes > attachmentByteLimit(mimeType)) return `${name} is too large to attach.`;
  return undefined;
}

export interface AttachmentUploadOptions {
  /** The open Space that admitted the picker or paste. */
  readonly origin?: { readonly selection: string };
  /** Stops staging. A dispatched upload settles before its receipt is discarded. */
  readonly signal?: RequestSignal;
}

export function checkAttachmentUploadCancellation(signal: RequestSignal | undefined): void {
  if (signal?.aborted) throw new BottoServiceError({ code: "failed", message: "Attachment cancelled." });
}
