import { requireNativeModule, requireNativeView } from "expo";
import type { ViewProps } from "react-native";

interface BottoFilesModule {
  stage(name: string, bytes: Uint8Array): Promise<string>;
  release(uri: string): Promise<void>;
  stagedBytes(uri: string, limit?: number): Promise<ArrayBuffer>;
  canPreview(uri: string): Promise<boolean>;
  save(uri: string): Promise<boolean>;
  cancelSave(uri: string): Promise<void>;
}

export default requireNativeModule<BottoFilesModule>("BottoFiles");
type PreviewProps = ViewProps & {
  uri: string;
  onZoomChanged: (event: { nativeEvent: { zoomed: boolean } }) => void;
};
export const QuickLook = requireNativeView<PreviewProps & {
  preferPDF: boolean;
  onQuickLookAttached: () => void;
}>(
  "BottoFiles", "ArtifactQuickLookView",
);
export const PreviewSwipeEdge = requireNativeView<ViewProps & { step: -1 | 1; onSwipe: () => void }>(
  "BottoFiles", "ArtifactSwipeEdgeView",
);
export const ZoomableImage = requireNativeView<PreviewProps & { filename: string; onDecodeFailed: () => void }>(
  "BottoFiles", "ArtifactImageView",
);
export const TextReader = requireNativeView<ViewProps & { text: string; appearance: "light" | "dark"; monospaced?: boolean }>(
  "BottoFiles", "ArtifactTextView",
);
