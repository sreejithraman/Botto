import { color } from "@botto/core/tokens";
import { ClipboardPasteButton, isPasteButtonAvailable } from "expo-clipboard";
import { TextInput } from "react-native";
import { textStyle } from "../design/fonts";
import { useSetupTone } from "./setupUI";

export function LinkField({ label, value, onChangeText, secret = false, testID }: {
  label: string;
  value: string;
  onChangeText: (text: string) => void;
  secret?: boolean;
  testID?: string;
}) {
  const tone = useSetupTone();
  return (
    <TextInput accessibilityLabel={label} testID={testID} value={value} onChangeText={onChangeText}
      placeholder={label} placeholderTextColor={color.inkTertiary[tone]} secureTextEntry={secret}
      keyboardType={secret ? "default" : "url"} autoCapitalize="none" autoCorrect={false}
      style={[textStyle("body"), {
        color: color.ink[tone], backgroundColor: color.surface[tone],
        minHeight: 50, borderRadius: 16, borderCurve: "continuous", paddingHorizontal: 16, paddingVertical: 12,
      }]} />
  );
}

export function PasteLink({ onPaste }: { onPaste: (value: string) => void }) {
  const tone = useSetupTone();
  return isPasteButtonAvailable ? (
    <ClipboardPasteButton acceptedContentTypes={["plain-text", "url"]} backgroundColor={color.action[tone]}
      foregroundColor={color.onAction[tone]} testID="t3-pair-paste"
      style={{ width: 100, height: 44 }} onPress={(data) => {
        if (data.type === "text") onPaste(data.text);
      }} />
  ) : null;
}
