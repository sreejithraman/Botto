import type { Message } from "@botto/core/contract";
import { failureWords, parseCommonMark, replyBlocks } from "@botto/core/presentation";
import { color } from "@botto/core/tokens";
import type { createLowlight } from "lowlight";
import { Fragment, memo, type ReactNode } from "react";
import { StyleSheet, Text, TextInput } from "react-native";
import { textStyle } from "../design/fonts";

export type SpaceTone = "light" | "dark";

type Markdown = ReturnType<typeof parseCommonMark>;
type MarkdownNode = Markdown["children"][number];
type CodeNode = ReturnType<ReturnType<typeof createLowlight>["highlight"]>["children"][number];
let highlighter: ReturnType<typeof createLowlight> | undefined;

export const ReplyText = memo(function ReplyText({ message, streaming, tone, ambiguous }: {
  message: Message;
  streaming: boolean;
  tone: SpaceTone;
  ambiguous: boolean;
}) {
  const outgoing = message.role === "user";
  return (
    // A new native text view reapplies colors even when UIKit's fallback comparison ignores styles.
    <TextInput key={tone} multiline editable={false} scrollEnabled={false} dataDetectorTypes={ambiguous ? "none" : "link"}
      testID={`transcript-text-${message.id}`}
      style={[styles.body, { color: outgoing ? color.onOutgoing[tone] : color.ink[tone] }]}
      selectionColor={color.action[tone]}>
      <Text>{message.role === "assistant" && !ambiguous ? (
        // One read-only UITextView lets a selection span paragraphs and code runs.
        replyBlocks(message, streaming).map((block) => (
          <Fragment key={block.id}>
            {block.kind === "text" ? markdown(block.source, tone) : block.kind === "file"
              ? block.raw
              : highlightedCode(block.source, block.kind === "preview" ? block.format : block.language, tone)}
          </Fragment>
        ))
      ) : message.failure ? failureText(message.failure) : message.text}</Text>
    </TextInput>
  );
});

function failureText(failure: NonNullable<Message["failure"]>) {
  const { title, next } = failureWords({ failure, now: new Date(), providerHelp: false, signInNeeded: false });
  return `${title}\n${next}`;
}

// CommonMark leaves GFM tables and strikethrough as readable source.
function markdown(source: string, tone: SpaceTone): ReactNode {
  let document: Markdown;
  try {
    document = parseCommonMark(source);
  } catch {
    return source;
  }
  const definitions = new Map(document.children.flatMap((node) =>
    node.type === "definition" ? [[node.identifier, node.url] as const] : []
  ));

  function nodes(children: readonly MarkdownNode[], separator = ""): ReactNode {
    return children.filter((node) => node.type !== "definition").map((node, index) => (
      <Fragment key={index}>{index > 0 && separator}{render(node)}</Fragment>
    ));
  }

  function link(children: readonly MarkdownNode[], url: string | undefined): ReactNode {
    const label = nodes(children);
    if (!url || !/^(https?:\/\/|mailto:)/iu.test(url)) return label;
    // The native read-only text view detects literal URLs and handles link interaction.
    const child = children.length === 1 ? children[0] : undefined;
    if (child?.type === "text" && (child.value === url || `mailto:${child.value}` === url)) return label;
    return <>{label}{` (${url})`}</>;
  }

  function render(node: MarkdownNode): ReactNode {
    switch (node.type) {
      case "paragraph": return nodes(node.children);
      case "text": return node.value;
      case "heading": return <Text style={node.depth <= 2 ? styles.heading : styles.strong}>{nodes(node.children)}</Text>;
      case "emphasis": return <Text style={styles.italic}>{nodes(node.children)}</Text>;
      case "strong": return <Text style={styles.strong}>{nodes(node.children)}</Text>;
      case "inlineCode": return <Text style={[styles.code, { backgroundColor: color.code[tone] }]}>{node.value}</Text>;
      case "code": return highlightedCode(node.value, node.lang ?? undefined, tone);
      case "link": return link(node.children, node.url);
      case "linkReference": return link(node.children, definitions.get(node.identifier));
      case "image":
      case "imageReference": return node.alt;
      case "break": return "\n";
      case "thematicBreak": return "────────";
      case "blockquote": return <Text style={{ color: color.inkSecondary[tone] }}>{nodes(node.children, "\n\n")}</Text>;
      case "list": return node.children.map((item, index) => {
        const marker = node.ordered ? `${(node.start ?? 1) + index}.` : "•";
        return <Fragment key={index}>{index > 0 && "\n"}{`${marker} `}{nodes(item.children, "\n")}</Fragment>;
      });
      case "html": return node.value;
      default: return null;
    }
  }

  const beginning = /^\s*?\n/u.test(source) ? "\n" : "";
  const ending = /\n\s*$/u.test(source) ? "\n" : "";
  return <>{beginning}{nodes(document.children, "\n\n")}{ending}</>;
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
});
