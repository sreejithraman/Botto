import { requireNativeModule, requireNativeView } from "expo";
import type { ViewProps } from "react-native";

interface BottoFilesModule {
  stage(name: string, bytes: Uint8Array): Promise<string>;
  release(uri: string): Promise<void>;
  canPreview(uri: string): Promise<boolean>;
  save(uri: string): Promise<boolean>;
  cancelSave(uri: string): Promise<void>;
}

export default requireNativeModule<BottoFilesModule>("BottoFiles");
export const QuickLook = requireNativeView<ViewProps & { uri: string }>("BottoFiles");
