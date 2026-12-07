import { attachmentByteLimit, attachmentLimits, attachmentUploadIssue } from "@botto/core/contract";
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

/**
 * A Paste added to the draft's files: each pasted file is copied out of the pasteboard only while the message has
 * room for it. Files that fail, or that the message can't carry, leave no copies behind and come back as `issue`;
 * the pasted text still comes back, as the Space composer keeps it.
 */
export async function pasteFreshAttachments(
  offer: string, current: readonly FreshAttachment[],
): Promise<{ files: FreshAttachment[]; text?: string; issue?: string }> {
  const { count, totalBytes } = attachmentLimits;
  const { files, text } = await nativeAttachments.capturePaste(offer, count - current.length + 1);
  const copies: FreshAttachment[] = [];
  try {
    if (current.length + files.length > count) throw new Error(budgetNotice);
    let room = totalBytes - current.reduce((total, file) => total + file.bytes, 0);
    for (const file of files) {
      const name = safeArtifactFilename(file.name);
      const limit = Math.min(attachmentByteLimit(file.mimeType), room);
      const copy = await nativeAttachments.copyPastedFile(file.id, limit);
      if (!copy) throw new Error(limit === room ? budgetNotice : `${name} is too large to attach.`);
      const pasted = attachment(copy.uri, safeArtifactFilename(copy.name), copy.mimeType);
      copies.push(pasted);
      room -= pasted.bytes;
    }
    validateFreshAttachments([...current, ...copies]);
    return { files: copies, text };
  } catch (failure) {
    for (const copy of copies) discardCopy(copy);
    return { files: [], text, issue: failure instanceof Error ? failure.message : "Couldn’t add the attachment." };
  } finally {
    for (const file of files) nativeAttachments.discardPastedFile(file.id);
  }
}

function discardCopy({ uri }: FreshAttachment) {
  try { new File(uri).delete(); } catch { /* Already gone. */ }
}

function attachment(uri: string, name: string, mimeType: string, size?: number): FreshAttachment {
  return { uri, name, mimeType, bytes: size ?? new File(uri).size };
}

/** The draft's files fit one message, and each is one the engine will take (`attachmentUploadIssue`). */
export function validateFreshAttachments(files: readonly FreshAttachment[]) {
  const { count, totalBytes } = attachmentLimits;
  if (files.length > count || files.reduce((total, file) => total + file.bytes, 0) > totalBytes) {
    throw new Error(budgetNotice);
  }
  for (const file of files) {
    const issue = attachmentUploadIssue(file.name, file.mimeType, file.bytes);
    if (issue) throw new Error(issue);
  }
}

const budgetNotice = "That’s more than one message can carry.";
