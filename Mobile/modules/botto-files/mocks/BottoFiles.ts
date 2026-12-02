import { View } from "react-native";

export async function stage(name: string, _bytes: Uint8Array) {
  return `file:///preview/${encodeURIComponent(name)}`;
}
export async function release(_uri: string) {}
export async function canPreview(_uri: string) { return true; }
export async function save(_uri: string) { return true; }
export async function cancelSave(_uri: string) {}
export const QuickLook = View;
