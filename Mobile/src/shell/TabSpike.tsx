import { createContext, useContext } from "react";
import { Button, StyleSheet, Text, TextInput } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

export const SpikeContext = createContext<{
  setPinCount: (count: number) => void;
  draft: string;
  setDraft: (draft: string) => void;
} | null>(null);

export function SpikePage({ title }: { title: string }) {
  const spike = useContext(SpikeContext);
  if (!spike) return null;

  return (
    <SafeAreaView style={styles.screen}>
      <Text accessibilityRole="header" testID="spike-title" style={styles.text}>{title}</Text>
      <TextInput
        style={styles.text}
        accessibilityLabel="Spike draft"
        testID="spike-draft"
        placeholder="Spike draft"
        value={spike.draft}
        onChangeText={spike.setDraft}
        returnKeyType="done"
      />
      <Button title="Show four pins" onPress={() => spike.setPinCount(4)} />
      <Button title="Show overflow" onPress={() => spike.setPinCount(5)} />
      <Button title="Show one pin" onPress={() => spike.setPinCount(1)} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, padding: 16, gap: 12 },
  text: { color: "#64605A", fontSize: 20 },
});
