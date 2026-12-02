import { BottoServiceError } from "@botto/core/contract";
import type { ProseAutosaver } from "@botto/core/presentation";
import { useState, useSyncExternalStore } from "react";
import { View } from "react-native";
import { Action, Detail, Field, row, Section } from "./ui";

export function ProseEditor({
  title, draft, read, connected,
}: {
  readonly title: string;
  readonly draft: ProseAutosaver;
  readonly read: () => Promise<string>;
  readonly connected: boolean;
}) {
  const { text, state } = useSyncExternalStore(draft.subscribe, draft.snapshot);
  const [working, setWorking] = useState(false);
  const conflict = state.kind === "failed" && BottoServiceError.is(state.error, "conflict");

  async function run(action: () => Promise<void>) {
    setWorking(true);
    try {
      await action();
    } finally {
      setWorking(false);
    }
  }

  return (
    <Section title={title}>
      <Field accessibilityLabel={title} multiline value={text} onChangeText={(value) => draft.edit(value)} />
      {(state.kind === "pending" || state.kind === "saving") && <Detail>Saving…</Detail>}
      {state.kind === "saved" && <Detail>Saved</Detail>}
      {state.kind === "failed" && (
        <>
          <Detail error>{conflict ? `${title} changed on the host. Your draft is still here.` : state.message}</Detail>
          <View style={row}>
            <Action label="Reload saved version" accessibilityLabel={`Reload saved ${title}`} disabled={working || !connected} onPress={() => void run(() => draft.reload(read))} />
            <Action
              label={conflict ? "Keep mine" : "Try again"}
              accessibilityLabel={conflict ? `Keep my ${title}` : `Retry saving ${title}`}
              disabled={working || !connected}
              onPress={() => void run(() => conflict ? draft.keepMine() : draft.flush())}
            />
          </View>
        </>
      )}
    </Section>
  );
}
