import { requireNativeModule, requireNativeView } from "expo";
import type { ViewProps } from "react-native";

export interface PastedFile {
  readonly id: string;
  readonly name: string;
  readonly mimeType: string;
}

interface BottoAttachments {
  capturePaste(offer: string, limit: number): Promise<{ files: PastedFile[]; text?: string }>;
  discardPaste(offer: string): void;
  copyPastedFile(id: string, limit: number): Promise<{ uri: string; name: string; mimeType: string } | null>;
  discardPastedFile(id: string): void;
  thumbnail(uri: string, mimeType: string): Promise<string | null>;
}

export default requireNativeModule<BottoAttachments>("BottoAttachments");

export const AttachmentPasteButton = requireNativeView<ViewProps & {
  enabled: boolean;
  tint?: string;
  fill?: string;
  onPaste: (event: { nativeEvent: { offer: string } }) => void;
}>("BottoAttachments");
