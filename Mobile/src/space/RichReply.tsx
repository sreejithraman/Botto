import type { BottoService, Conversation, Message } from "@botto/core/contract";
import { previewByteLimit, type ReplyBlock } from "@botto/core/presentation";
import { color, space } from "@botto/core/tokens";
import { createContext, useContext, useLayoutEffect, useMemo, useState } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import NativePreview, { FileViewport, type PreviewDocument } from "../../modules/botto-rich-content/BottoRichContent";
import { textStyle } from "../design/fonts";
import { useCovering } from "./covering";
import type { SpaceTone } from "./ReplyText";

export interface RichReplyOrigin {
  service: BottoService;
  conversation?: Conversation;
  spaceId: string;
}

export const RichReplyOriginContext = createContext<RichReplyOrigin | undefined>(undefined);
type Block = Extract<ReplyBlock, { kind: "preview" | "file" }>;

export function RichReply({ message, block, tone, hasOriginalCard = false }: {
  message: Message; block: Block; tone: SpaceTone; hasOriginalCard?: boolean;
}) {
  const origin = useContext(RichReplyOriginContext);
  // Saved transcript text remains readable before the service confirms the open Space.
  const canonical = origin?.conversation?.messages.filter((item) => item.id === message.id);
  if (!origin || (origin.conversation && (canonical?.length !== 1 || canonical[0].role !== "assistant" || canonical[0].text !== message.text))) {
    if (hasOriginalCard && block.kind === "file") return null;
    return <Text selectable style={{ color: color.ink[tone] }}>{block.raw}</Text>;
  }

  const { spaceId, conversation } = origin;
  const selection = conversation?.selection;
  const occurrence = JSON.stringify([spaceId, selection, message.id, block.id]);
  if (block.kind === "file") {
    if (!conversation || conversation.isWorking || !block.isComplete || !/\.(?:html?|xhtml)$/iu.test(block.file.attachment.name)) {
      return hasOriginalCard ? null : <Text selectable style={{ color: color.ink[tone] }}>{block.file.attachment.name}</Text>;
    }
    return <FileReply key={JSON.stringify([occurrence, message.text])} block={block} service={origin.service} spaceId={spaceId} selection={conversation.selection} message={message} occurrence={occurrence} tone={tone} hasOriginalCard={hasOriginalCard} />;
  }
  return <Preview key={JSON.stringify([occurrence, block.raw])} document={{ occurrence, offset: block.id, format: block.format, source: block.source, raw: block.raw }} tone={tone} />;
}

function FileReply({ block, service, spaceId, selection, message, occurrence, tone, hasOriginalCard }: {
  block: Extract<Block, { kind: "file" }>; service: BottoService; spaceId: string; selection: string; message: Message; occurrence: string; tone: SpaceTone; hasOriginalCard: boolean;
}) {
  const [visible, setVisible] = useState(false);
  const [result, setResult] = useState<{ source: string } | { error: string }>();
  const { name, mimeType, path } = block.file.attachment;
  const attachment = useMemo(() => ({ name, mimeType, path }), [name, mimeType, path]);
  const { id: messageId, text } = message;
  useLayoutEffect(() => {
    if (!visible || result) return;
    let current = true;
    async function read() {
      const file = await service.downloadAttachment(attachment, { spaceId, origin: { selection, messageId, text } });
      if (!current) return;
      const invalid = "This preview needs a nonempty UTF-8 HTML file up to 128 KiB.";
      if (!file.data.length || file.data.length > previewByteLimit("html")) throw new Error(invalid);
      let source: string;
      try { source = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(file.data); }
      catch { throw new Error(invalid); }
      if (!source || source.includes("\0")) throw new Error(invalid);
      setResult({ source });
    }
    void read().catch((error: unknown) => {
      if (current) setResult({ error: error instanceof Error ? error.message : "This file could not be loaded." });
    });
    return () => { current = false; };
  }, [service, spaceId, selection, messageId, text, attachment, visible, result]);

  return (
    <View style={[styles.stack, hasOriginalCard && !result && styles.pendingFile]}>
      <FileViewport style={StyleSheet.absoluteFill} pointerEvents="none" accessible={false}
        testID={`file-viewport-${messageId}-${block.id}`} onExposure={(event) => setVisible(event.nativeEvent.visible)} />
      {!hasOriginalCard && <Text selectable style={{ color: color.inkSecondary[tone] }}>{name}</Text>}
      {result && ("source" in result ? (
        <Preview document={{ occurrence, offset: block.id, format: "html", raw: block.raw, source: result.source,
          initialHeight: block.file.height }} tone={tone} />
      ) : (
        <View><Text style={{ color: color.ink[tone] }}>{result.error}</Text>
          <Action text="Retry" label="Retry file preview" onPress={() => setResult(undefined)} tone={tone} /></View>
      ))}
    </View>
  );
}

function Action({ text, label, onPress, tone }: { text: string; label: string; onPress: () => void; tone: SpaceTone }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={styles.action}>
    <Text style={[textStyle("caption"), { color: color.action[tone] }]}>{text}</Text>
  </Pressable>;
}

function Preview({ document, tone }: { document: PreviewDocument; tone: SpaceTone }) {
  const [mode, setMode] = useState<"source" | "expanded">();
  useCovering(mode !== undefined);
  const format = document.format === "mermaid" ? "Mermaid" : document.format.toUpperCase();
  const title = document.format === "mermaid" ? "Mermaid diagram" : `${format} preview`;
  const source = <Action text="Source" label={`Show ${format} source`} onPress={() => setMode("source")} tone={tone} />;
  const sheetTitle = mode === "source" ? `${format} source` : title;
  const ink = { color: color.ink[tone] };
  return (
    <View style={styles.stack}>
      <View style={styles.toolbar}>
        <Text style={[styles.title, ink]}>{title}</Text>
        {source}
        <Action text="Expand" label={`Expand ${title}`} onPress={() => setMode("expanded")} tone={tone} />
      </View>
      <NativePreview document={document} expanded={false}
        style={{ height: (document.initialHeight ?? 120) + (document.format === "html" ? 0 : 52) }} />
      {mode && <Modal presentationStyle="pageSheet" visible onRequestClose={() => setMode(undefined)}>
        <SafeAreaView style={[styles.sheet, { backgroundColor: color.paper[tone] }]}>
          <View style={styles.toolbar}>
            <Text accessibilityRole="header" style={[styles.title, ink]}>{sheetTitle}</Text>
            {mode === "expanded" && source}
            <Action text="Done" label={`Close ${sheetTitle}`} onPress={() => setMode(undefined)} tone={tone} />
          </View>
          {mode === "expanded" ? <NativePreview document={document} expanded style={styles.expanded} /> :
            <ScrollView><Text selectable accessibilityLabel="Preview source" style={[ink, styles.code]}>{document.source}</Text></ScrollView>}
        </SafeAreaView>
      </Modal>}
    </View>
  );
}

const styles = StyleSheet.create({
  stack: { gap: space[2] },
  // The absolute exposure marker needs nonempty bounds before a preview is loaded.
  pendingFile: { minHeight: space[4] },
  toolbar: { flexDirection: "row", alignItems: "center", gap: space[2], flexWrap: "wrap" },
  title: { ...textStyle("caption"), flexGrow: 1 },
  action: { minWidth: 44, minHeight: 44, justifyContent: "center", alignItems: "center" },
  sheet: { flex: 1, padding: space[4], gap: space[2] },
  expanded: { flex: 1 },
  code: { fontFamily: "Menlo", fontSize: 14 },
});
