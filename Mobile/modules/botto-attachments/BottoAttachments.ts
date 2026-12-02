import { requireNativeModule } from "expo";

export interface PastedFile {
  readonly id: string;
  readonly name: string;
  readonly mimeType: string;
}

interface BottoAttachments {
  capturePaste(limit: number): Promise<{ files: PastedFile[]; text?: string }>;
  copyPastedFile(id: string, limit: number): Promise<{ uri: string; name: string; mimeType: string } | null>;
  discardPastedFile(id: string): void;
  thumbnail(uri: string, mimeType: string): Promise<string | null>;
}

export default requireNativeModule<BottoAttachments>("BottoAttachments");
