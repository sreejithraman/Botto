import type { PreviewFormat } from "@botto/core/presentation";
import { requireNativeView } from "expo";
import type { NativeSyntheticEvent, ViewProps } from "react-native";

export interface PreviewDocument {
  occurrence: string;
  offset: number;
  format: PreviewFormat;
  source: string;
  raw: string;
  initialHeight?: number;
}

// No page callbacks or imperative commands. WebKit's bounded measurement is
// applied directly to the native view's layout.
export default requireNativeView<ViewProps & { document: PreviewDocument; expanded: boolean; paused?: boolean }>("BottoRichContent", "BottoRichView");

export const FileViewport = requireNativeView<ViewProps & {
  onExposure: (event: NativeSyntheticEvent<{ visible: boolean }>) => void;
}>("BottoRichContent", "FileViewportView");
