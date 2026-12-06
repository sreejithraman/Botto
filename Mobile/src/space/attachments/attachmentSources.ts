import { attachmentByteLimit, attachmentUploadIssue } from "@botto/core/contract";
import { mimeTypeOf, safeArtifactFilename } from "@botto/core/presentation";
import { getDocumentAsync } from "expo-document-picker";
import { File } from "expo-file-system";
import { launchImageLibraryAsync, UIImagePickerPreferredAssetRepresentationMode } from "expo-image-picker";
import nativeAttachments from "../../../modules/botto-attachments/BottoAttachments";
import { photoFixtureEnabled, photoFixtureInputs } from "./photoFixture";
import { attachmentExcerpt, type SentAttachmentPreview } from "./sentAttachmentPreviews";

export type AttachmentSource = "photos" | "files" | { readonly paste: string };

export interface AttachmentInput {
  readonly name: string;
  readonly mimeType: string;
  read(remainingBytes: number): Promise<SentAttachmentPreview & { data: Uint8Array; name?: string; mimeType?: string }>;
  discard(): void;
}

export interface AttachmentPick {
  readonly inputs: readonly AttachmentInput[];
  readonly text?: string;
}

export const attachmentBudgetNotice = "That’s more than one message can carry.";

export async function pickAttachments(source: AttachmentSource, room: number): Promise<AttachmentPick> {
  if (typeof source !== "string") {
    const { files, text } = await nativeAttachments.capturePaste(source.paste, room + 1);
    return { text, inputs: files.map((file) => ({
      name: safeArtifactFilename(file.name), mimeType: file.mimeType,
      read: async (remainingBytes) => {
        const limit = Math.min(remainingBytes, attachmentByteLimit(file.mimeType));
        const copy = await nativeAttachments.copyPastedFile(file.id, limit);
        if (!copy) {
          if (limit === remainingBytes) throw new Error(attachmentBudgetNotice);
          throw new Error(`${safeArtifactFilename(file.name)} is too large to attach.`);
        }
        const scratch = new File(copy.uri);
        try { return await readFile(scratch, safeArtifactFilename(copy.name), copy.mimeType, remainingBytes); }
        finally { deleteCopy(scratch); }
      },
      discard: () => nativeAttachments.discardPastedFile(file.id),
    })) };
  }
  if (room <= 0) throw new Error(attachmentBudgetNotice);
  if (source === "photos") {
    if (photoFixtureEnabled()) return { inputs: photoFixtureInputs(room) };
    const { assets } = await launchImageLibraryAsync({
      mediaTypes: ["images"], allowsMultipleSelection: true, selectionLimit: room, orderedSelection: true,
      preferredAssetRepresentationMode: UIImagePickerPreferredAssetRepresentationMode.Compatible,
    });
    return { inputs: (assets ?? []).map((asset) => {
      const file = new File(asset.uri);
      const mimeType = asset.mimeType ?? mimeTypeOf(file.name);
      const name = asset.fileName ?? (file.extension ? `Photo${file.extension}` : "Photo");
      return pickedFile(file, name, mimeType);
    }) };
  }
  const { assets } = await getDocumentAsync({ multiple: true, copyToCacheDirectory: true });
  return { inputs: (assets ?? []).map((asset) => pickedFile(
    new File(asset.uri), asset.name, asset.mimeType ?? mimeTypeOf(asset.name),
  )) };
}

function pickedFile(file: File, name: string, mimeType: string): AttachmentInput {
  return {
    name, mimeType,
    read: (remainingBytes) => readFile(file, name, mimeType, remainingBytes),
    discard: () => deleteCopy(file),
  };
}

async function readFile(file: File, name: string, mimeType: string, remainingBytes: number) {
  const bytes = file.size;
  const issue = attachmentUploadIssue(name, mimeType, bytes);
  if (issue) throw new Error(issue);
  if (bytes > remainingBytes) throw new Error(attachmentBudgetNotice);
  const data = await file.bytes();
  const thumbnail = await nativeAttachments.thumbnail(file.uri, mimeType).catch(() => null);
  return { data, name, mimeType, thumbnail: thumbnail ?? undefined, excerpt: thumbnail ? undefined : attachmentExcerpt(data, name, mimeType) };
}

function deleteCopy(file: File) {
  try { file.delete(); } catch { /* The provider may already have removed its temporary copy. */ }
}
