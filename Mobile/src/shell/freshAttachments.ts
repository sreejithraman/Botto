import { attachmentByteLimit, attachmentLimits } from "@botto/core/contract";
import { safeArtifactFilename } from "@botto/core/presentation";
import { getDocumentAsync } from "expo-document-picker";
import { File } from "expo-file-system";
import { launchImageLibraryAsync } from "expo-image-picker";
import nativeAttachments from "../../modules/botto-attachments/BottoAttachments";

export interface FreshAttachment {
  readonly uri: string;
  readonly name: string;
  readonly mimeType: string;
  readonly bytes: number;
}

export async function pickFreshAttachments(source: "photos" | "files"): Promise<FreshAttachment[]> {
  if (source === "photos") {
    const { assets } = await launchImageLibraryAsync({
      mediaTypes: ["images"], allowsMultipleSelection: true, selectionLimit: attachmentLimits.count,
    });
    return (assets ?? []).map((asset) => attachment(
      asset.uri, asset.fileName ?? "Photo", asset.mimeType ?? "image/jpeg", asset.fileSize,
    ));
  }
  const { assets } = await getDocumentAsync({ multiple: true, copyToCacheDirectory: true });
  return (assets ?? []).map((asset) => attachment(
    asset.uri, asset.name, asset.mimeType ?? "application/octet-stream", asset.size,
  ));
}

/** A Paste's files, copied out of the pasteboard, and its text. */
export async function pasteFreshAttachments(offer: string, room: number): Promise<{ files: FreshAttachment[]; text?: string }> {
  const { files, text } = await nativeAttachments.capturePaste(offer, room + 1);
  const copies: FreshAttachment[] = [];
  try {
    for (const file of files) {
      const copy = await nativeAttachments.copyPastedFile(file.id, attachmentByteLimit(file.mimeType));
      if (!copy) throw new Error(`${safeArtifactFilename(file.name)} is too large to attach.`);
      copies.push(attachment(copy.uri, safeArtifactFilename(copy.name), copy.mimeType));
    }
  } finally {
    for (const file of files) nativeAttachments.discardPastedFile(file.id);
  }
  return { files: copies, text };
}

function attachment(uri: string, name: string, mimeType: string, size?: number): FreshAttachment {
  return { uri, name, mimeType, bytes: size ?? new File(uri).size };
}

export function validateFreshAttachments(files: readonly FreshAttachment[]) {
  const { count, totalBytes, imageBytes, fileBytes } = attachmentLimits;
  if (files.length > count || files.reduce((total, file) => total + file.bytes, 0) > totalBytes) {
    throw new Error("That’s more than one message can carry.");
  }
  for (const file of files) {
    if (file.bytes > (file.mimeType.startsWith("image/") ? imageBytes : fileBytes)) {
      throw new Error(`${file.name} is too large to attach.`);
    }
  }
}
