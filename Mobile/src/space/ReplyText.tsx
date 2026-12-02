import type { Attachment, Message } from "@botto/core/contract";
import { failureWords, parseReplyMarkdown, replyBlocks } from "@botto/core/presentation";
import { color, radius, space } from "@botto/core/tokens";
import type { createLowlight } from "lowlight";
import { Fragment, memo, type ReactNode } from "react";
import { ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View, type StyleProp, type TextStyle } from "react-native";
import { textStyle } from "../design/fonts";
import { RichReply } from "./RichReply";

export type SpaceTone = "light" | "dark";

type Markdown = ReturnType<typeof parseReplyMarkdown>;
type MarkdownNode = Markdown["children"][number];
type Table = Extract<MarkdownNode, { type: "table" }>;
type ReplyPart = { kind: "text"; children: ReactNode[] } | { kind: "element"; element: ReactNode };
type CodeNode = ReturnType<ReturnType<typeof createLowlight>["highlight"]>["children"][number];
let highlighter: ReturnType<typeof createLowlight> | undefined;

export const ReplyText = memo(function ReplyText({ message, streaming, tone, ambiguous, originalFiles }: {
  message: Message;
  streaming: boolean;
  tone: SpaceTone;
  ambiguous: boolean;
  originalFiles?: readonly Attachment[];
}) {
  const outgoing = message.role === "user";
  const parts: ReplyPart[] = [];
  const appendText = (content: ReactNode, separator = "") => {
    const last = parts.at(-1);
    if (last?.kind === "text") {
      last.children.push(<Fragment key={last.children.length}>{separator}{content}</Fragment>);
    } else {
      parts.push({ kind: "text", children: [<Fragment key={0}>{content}</Fragment>] });
    }
  };

  if (message.role === "assistant" && !ambiguous) {
    for (const block of replyBlocks(message, streaming)) {
      if (block.kind === "text") {
        markdown(block.source, tone, streaming, appendText, (element) => parts.push({ kind: "element", element }));
      } else if (block.kind === "code") {
        appendText(highlightedCode(block.source, block.language, tone));
      } else {
        const hasOriginalCard = block.kind === "file" &&
          originalFiles?.some(({ path }) => path === block.file.attachment.path);
        parts.push({ kind: "element", element: <RichReply message={message} block={block} tone={tone} hasOriginalCard={hasOriginalCard} /> });
      }
    }
  } else {
    appendText(message.failure ? failureText(message.failure) : message.text);
  }
  if (parts.length === 0) appendText("");

  // Keep consecutive prose and code in one native selection surface. Tables
  // sit between surfaces because a UITextView can't host a horizontal scroller.
  const elements = parts.map((part, index) => part.kind === "element" ? (
    <Fragment key={index}>{part.element}</Fragment>
  ) : (
    <ReadableText key={index} tone={tone} streaming={streaming} detectLinks={!ambiguous}
      testID={`transcript-text-${message.id}${index ? `-part-${index}` : ""}`}
      style={[styles.body, { color: outgoing ? color.onOutgoing[tone] : color.ink[tone] }]}>
      {part.children}
    </ReadableText>
  ));

  return elements.length > 1 ? <View style={styles.parts}>{elements}</View> : elements[0];
});

function ReadableText({ children, tone, streaming, style, testID, detectLinks = true, header = false }: {
  children: ReactNode;
  tone: SpaceTone;
  streaming: boolean;
  style: StyleProp<TextStyle>;
  testID?: string;
  detectLinks?: boolean;
  header?: boolean;
}) {
  return (
    // Remount to reapply tone and measure the last chunk against the final text.
    <TextInput key={`${tone}:${streaming}`} multiline editable={false} scrollEnabled={false} dataDetectorTypes={detectLinks ? "link" : "none"}
      accessibilityRole={header ? "header" : undefined} testID={testID} style={style} selectionColor={color.action[tone]}>
      <Text>{children}</Text>
    </TextInput>
  );
}

function failureText(failure: NonNullable<Message["failure"]>) {
  const { title, next } = failureWords({ failure, now: new Date(), providerHelp: false, signInNeeded: false });
  return `${title}\n${next}`;
}

function markdown(source: string, tone: SpaceTone, streaming: boolean,
  appendText: (content: ReactNode, separator?: string) => void, appendTable: (element: ReactNode) => void,
) {
  let document: Markdown;
  try {
    document = parseReplyMarkdown(source);
  } catch {
    appendText(source);
    return;
  }
  const definitions = new Map(document.children.flatMap((node) =>
    node.type === "definition" ? [[node.identifier, node.url] as const] : []
  ));

  function nodes(children: readonly MarkdownNode[]): ReactNode {
    return children.map((node, index) => <Fragment key={index}>{render(node)}</Fragment>);
  }

  function link(children: readonly MarkdownNode[], url: string | undefined): ReactNode {
    const label = nodes(children);
    if (!url || !/^(https?:\/\/|mailto:)/iu.test(url)) return label;
    // The native read-only text view detects literal URLs and handles link interaction.
    const child = children.length === 1 ? children[0] : undefined;
    if (child?.type === "text") {
      const value = child.value;
      if (value === url || `mailto:${value}` === url || (/^www\./iu.test(value) && `http://${value}` === url)) return label;
    }
    return <>{label}{` (${url})`}</>;
  }

  function render(node: MarkdownNode): ReactNode {
    switch (node.type) {
      case "paragraph": return nodes(node.children);
      case "text": return node.value;
      case "heading": return <Text style={node.depth <= 2 ? styles.heading : styles.strong}>{nodes(node.children)}</Text>;
      case "emphasis": return <Text style={styles.italic}>{nodes(node.children)}</Text>;
      case "strong": return <Text style={styles.strong}>{nodes(node.children)}</Text>;
      case "delete": return <Text style={styles.strike}>{nodes(node.children)}</Text>;
      case "inlineCode": return <Text style={[styles.code, { backgroundColor: color.code[tone] }]}>{node.value}</Text>;
      case "code": return highlightedCode(node.value, node.lang ?? undefined, tone);
      case "link": return link(node.children, node.url);
      case "linkReference": return link(node.children, definitions.get(node.identifier));
      case "image":
      case "imageReference": return node.alt;
      case "break": return "\n";
      case "thematicBreak": return "────────";
      case "footnoteDefinition":
      case "footnoteReference": return source.slice(node.position?.start.offset, node.position?.end.offset);
      case "html": return node.value;
      default: return null;
    }
  }

  function blocks(children: readonly MarkdownNode[], separator: string, first = "", quoted = false) {
    const text = (content: ReactNode, before: string) =>
      appendText(quoted ? <Text style={{ color: color.inkSecondary[tone] }}>{content}</Text> : content, before);
    children.filter((node) => node.type !== "definition").forEach((node, index) => {
      const before = index === 0 ? first : separator;
      if (node.type === "table") {
        appendTable(<ReplyTable table={node} tone={tone} streaming={streaming} renderCell={nodes} />);
      } else if (node.type === "blockquote") {
        blocks(node.children, "\n\n", before, true);
      } else if (node.type === "list") {
        node.children.forEach((item, itemIndex) => {
          const marker = item.checked != null ? (item.checked ? "☑" : "☐")
            : node.ordered ? `${(node.start ?? 1) + itemIndex}.` : "•";
          text(`${marker} `, itemIndex === 0 ? before : "\n");
          blocks(item.children, "\n", "", quoted);
        });
      } else {
        text(render(node), before);
      }
    });
  }

  const content = document.children.filter((node) => node.type !== "definition");
  if (content[0]?.type !== "table" && /^\s*?\n/u.test(source)) appendText("\n");
  blocks(content, "\n\n");
  if (content.at(-1)?.type !== "table" && /\n\s*$/u.test(source)) appendText("\n");
}

function ReplyTable({ table, tone, streaming, renderCell }: {
  table: Table;
  tone: SpaceTone;
  streaming: boolean;
  renderCell: (children: readonly MarkdownNode[]) => ReactNode;
}) {
  const { fontScale } = useWindowDimensions();
  const columnWidth = Math.min(280, 124 * fontScale);
  const columnCount = table.children.reduce((count, row) => Math.max(count, row.children.length), 0);
  const contentWidth = columnWidth * columnCount;

  return (
    <ScrollView horizontal directionalLockEnabled alwaysBounceHorizontal={false} accessibilityLabel="Table" role="table"
      style={[styles.table, { width: contentWidth + 2 * StyleSheet.hairlineWidth, borderColor: color.lineSubtle[tone] }]}
      contentContainerStyle={{ width: contentWidth, flexDirection: "column" }}>
      {table.children.map((row, index) => {
        const header = index === 0;
        return (
          <View key={index} role="row" style={[styles.tableRow, {
            backgroundColor: header ? color.surface[tone] : color.raised[tone],
            borderColor: color.lineSubtle[tone],
            borderBottomWidth: index + 1 < table.children.length ? StyleSheet.hairlineWidth : 0,
          }]}>
            {row.children.map((cell, column) => (
              <View key={column} style={[styles.tableCell, { width: columnWidth }]}>
                <ReadableText tone={tone} streaming={streaming} header={header} style={[header ? styles.tableHeader : styles.tableBody, {
                  color: header ? color.inkSecondary[tone] : color.ink[tone],
                  textAlign: table.align?.[column] ?? "left",
                }]}>{renderCell(cell.children)}</ReadableText>
              </View>
            ))}
          </View>
        );
      })}
    </ScrollView>
  );
}

function highlightedCode(source: string, language: string | undefined, tone: SpaceTone): ReactNode {
  // Plain replies and very long code blocks don't need to load the grammar registry.
  let tokens: readonly CodeNode[] | undefined;
  if (language && source.length <= 32_768) {
    if (!highlighter) {
      const { common, createLowlight } = require("lowlight") as typeof import("lowlight");
      highlighter = createLowlight(common);
    }
    if (highlighter.registered(language)) {
      try {
        tokens = highlighter.highlight(language, source).children;
      } catch {
        // Keep the canonical code even if a language grammar rejects it.
      }
    }
  }
  return (
    <Text style={[styles.code, { backgroundColor: color.code[tone] }]}>
      {tokens ? codeTokens(tokens, tone) : source}
      {source && !source.endsWith("\n") ? "\n" : ""}
    </Text>
  );
}

function codeTokens(tokens: readonly CodeNode[], tone: SpaceTone): ReactNode {
  return tokens.map((token, index) => {
    if (token.type === "text") return token.value;
    if (token.type !== "element") return null;
    const classes = token.properties.className;
    const kind = Array.isArray(classes) ? classes[0] : undefined;
    let ink = color.action[tone];
    if (kind === "hljs-comment" || kind === "hljs-quote") ink = color.inkSecondary[tone];
    if (kind === "hljs-string" || kind === "hljs-regexp") ink = color.running[tone];
    if (kind === "hljs-number" || kind === "hljs-literal") ink = color.error[tone];
    return <Text key={index} style={{ color: ink }}>{codeTokens(token.children, tone)}</Text>;
  });
}

const styles = StyleSheet.create({
  body: { ...textStyle("body"), padding: 0 },
  heading: textStyle("headline"),
  code: textStyle("code"),
  strong: { fontWeight: "bold" },
  italic: { fontStyle: "italic" },
  strike: { textDecorationLine: "line-through" },
  parts: { gap: space[2] },
  table: { flexGrow: 0, maxWidth: "100%", borderRadius: radius.medium, borderWidth: StyleSheet.hairlineWidth, overflow: "hidden" },
  tableRow: { flexDirection: "row" },
  tableCell: { paddingHorizontal: space[3], paddingVertical: space[2] },
  tableHeader: { ...textStyle("footnote"), padding: 0 },
  tableBody: { ...textStyle("callout"), padding: 0 },
});
