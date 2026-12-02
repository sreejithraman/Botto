import { Button, ConfirmationDialog, Host, HStack, Picker, Spacer, Text } from "@expo/ui/swift-ui";
import {
  accessibilityHidden, accessibilityIdentifier, accessibilityLabel, buttonStyle, contentShape, disabled, foregroundColor,
  frame, labelsHidden, padding, pickerStyle, shapes, tag,
} from "@expo/ui/swift-ui/modifiers";
import { color, space } from "@botto/core/tokens";
import { useState } from "react";
import { appearanceLabels, type AppAppearance, readAppearance, saveAppearance } from "./appearance";
import { useSettingsTone } from "./SettingsForm";

const options = Object.entries(appearanceLabels) as [AppAppearance, string][];
const forgetMessage = "Saved pairing details, drafts, cached messages, and notifications will be removed from this device. Botto’s memory and spaces stay on the Mac.";
const rowLayout = [frame({ minHeight: 46 }), padding({ horizontal: space[3] })];

export function AppearancePicker() {
  const tone = useSettingsTone();
  const [appearance, setAppearance] = useState(readAppearance);
  return (
    <Host matchContents={{ vertical: true }} style={{ width: "100%" }} seedColor={color.action[tone]}>
      <HStack modifiers={rowLayout}>
        <Text modifiers={[accessibilityHidden(true)]}>Appearance</Text>
        <Spacer />
        <Picker<AppAppearance>
          label="Appearance"
          selection={appearance}
          onSelectionChange={(chosen) => {
            saveAppearance(chosen);
            setAppearance(chosen);
          }}
          modifiers={[pickerStyle("menu"), labelsHidden(), accessibilityLabel("Appearance"), accessibilityIdentifier("settings.appearance")]}
        >
          {options.map(([value, label]) => <Text key={value} modifiers={[tag(value)]}>{label}</Text>)}
        </Picker>
      </HStack>
    </Host>
  );
}

export function ForgetConnectionRow({ busy, onConfirm }: { busy: boolean; onConfirm: () => void }) {
  const tone = useSettingsTone();
  const [open, setOpen] = useState(false);
  return (
    <Host matchContents={{ vertical: true }} style={{ width: "100%" }} seedColor={color.error[tone]}>
      <ConfirmationDialog title="Forget this connection?" titleVisibility="visible" isPresented={open} onIsPresentedChange={setOpen}>
        <ConfirmationDialog.Trigger>
          <Button
            role="destructive"
            onPress={() => setOpen(true)}
            modifiers={[buttonStyle("plain"), disabled(busy), accessibilityIdentifier("settings.forget")]}
          >
            <HStack modifiers={[...rowLayout, contentShape(shapes.rectangle())]}>
              <Text modifiers={[foregroundColor(color.error[tone])]}>Forget this connection</Text>
              <Spacer />
            </HStack>
          </Button>
        </ConfirmationDialog.Trigger>
        <ConfirmationDialog.Actions>
          <Button label="Forget on this device" role="destructive" onPress={onConfirm} />
          <Button label="Cancel" role="cancel" />
        </ConfirmationDialog.Actions>
        <ConfirmationDialog.Message><Text>{forgetMessage}</Text></ConfirmationDialog.Message>
      </ConfirmationDialog>
    </Host>
  );
}
