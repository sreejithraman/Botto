import { Host, HStack, Picker, Spacer, Text, Toggle, VStack } from "@expo/ui/swift-ui";
import { accessibilityHidden, accessibilityIdentifier, accessibilityLabel, disabled, frame, labelsHidden, pickerStyle, tag } from "@expo/ui/swift-ui/modifiers";
import { color, space } from "@botto/core/tokens";
import { useSyncExternalStore } from "react";
import { useColorScheme } from "react-native";
import { haptics, type HapticMode } from "./index";

const modes: Record<HapticMode, string> = { off: "Off", subtle: "Subtle", playful: "Playful" };

export function TouchSettingsRows() {
  const { mode, streamingEnabled } = useSyncExternalStore(haptics.subscribe, haptics.getPreferences);
  const tone = useColorScheme() === "dark" ? "dark" : "light";

  return (
    <Host matchContents={{ vertical: true }} style={{ width: "100%" }} seedColor={color.action[tone]}>
      <VStack spacing={space[2]}>
        <HStack modifiers={[frame({ minHeight: 44 })]}>
          <Text modifiers={[accessibilityHidden(true)]}>Haptics</Text>
          <Spacer />
          <Picker<HapticMode>
            label="Haptics"
            selection={mode}
            onSelectionChange={haptics.setMode}
            modifiers={[pickerStyle("menu"), labelsHidden(), accessibilityLabel("Haptics"), accessibilityIdentifier("settings.haptics")]}
          >
            {Object.entries(modes).map(([value, title]) => (
              <Text key={value} modifiers={[tag(value)]}>{title}</Text>
            ))}
          </Picker>
        </HStack>
        <Toggle
          label="Pulse while streaming"
          isOn={streamingEnabled}
          onIsOnChange={haptics.setStreamingEnabled}
          modifiers={[disabled(mode === "off"), frame({ minHeight: 44 }), accessibilityIdentifier("settings.streamingHaptics")]}
        />
      </VStack>
    </Host>
  );
}
