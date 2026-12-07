import { color } from "@botto/core/tokens";
import { Button, Host, Image, Menu } from "@expo/ui/swift-ui";
import {
  accessibilityHidden, accessibilityIdentifier, accessibilityLabel, buttonStyle, disabled, font, frame, menuIndicator,
  menuStyle, tint,
} from "@expo/ui/swift-ui/modifiers";
import { StyleSheet } from "react-native";
import nativeAttachments, { AttachmentPasteButton } from "../../../modules/botto-attachments/BottoAttachments";
import type { AttachmentSource } from "./attachmentSources";

/** A composer's attachment controls: the plus menu, for the photo library or a file, and the system Paste control. */
export function AttachControls({ enabled, tone, onPick }: {
  enabled: boolean;
  tone: "light" | "dark";
  onPick: (source: AttachmentSource) => Promise<void>;
}) {
  return (
    <>
      <Host matchContents>
        <Menu label={<Image systemName="plus" color={color.inkSecondary[tone]}
          modifiers={[font({ size: 17, weight: "medium" }), frame({ width: 44, height: 44 }), accessibilityHidden()]} />}
          modifiers={[menuStyle("button"), buttonStyle("plain"), menuIndicator("hidden"), tint(color.action[tone]),
            accessibilityLabel("Add attachment"), accessibilityIdentifier("composer-add-attachment"), disabled(!enabled)]}>
          <Button label="Photo library" systemImage="photo" onPress={() => void onPick("photos")} />
          <Button label="Choose a file" systemImage="doc" onPress={() => void onPick("files")} />
        </Menu>
      </Host>
      <AttachmentPasteButton style={styles.paste} testID="composer-paste-attachment" enabled={enabled}
        tint={color.inkSecondary[tone]} fill={color.raised[tone]}
        onPaste={({ nativeEvent: { offer } }) => {
          void onPick({ paste: offer }).finally(() => nativeAttachments.discardPaste(offer));
        }} />
    </>
  );
}

const styles = StyleSheet.create({
  paste: { width: 44, height: 44 },
});
