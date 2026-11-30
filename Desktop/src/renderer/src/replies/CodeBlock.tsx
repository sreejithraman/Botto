import type { Element, ElementContent, Root } from "hast";
import { common, createLowlight } from "lowlight";
import { type ReactNode, useEffect, useMemo, useState } from "react";

import { cx } from "../../../ui/components/cx.ts";

const lowlight = createLowlight(common);

/** Highlighting stops past this size; bigger code stays plain and selectable. */
const highlightLimit = 100_000;

const languageNames: Readonly<Record<string, string>> = {
  js: "JavaScript",
  javascript: "JavaScript",
  ts: "TypeScript",
  typescript: "TypeScript",
  tsx: "TypeScript",
  jsx: "JavaScript",
  py: "Python",
  python: "Python",
  sh: "Shell",
  bash: "Shell",
  zsh: "Shell",
  shell: "Shell",
  json: "JSON",
  html: "HTML",
  htm: "HTML",
  svg: "SVG",
  xml: "XML",
  css: "CSS",
  sql: "SQL",
  swift: "Swift",
  go: "Go",
  rust: "Rust",
  rs: "Rust",
  rb: "Ruby",
  ruby: "Ruby",
  java: "Java",
  kotlin: "Kotlin",
  c: "C",
  cpp: "C++",
  yaml: "YAML",
  yml: "YAML",
  md: "Markdown",
  markdown: "Markdown",
  mermaid: "Mermaid",
  diff: "Diff",
};

export function languageLabel(language: string | undefined): string {
  if (!language) return "Code";
  return languageNames[language.toLowerCase()] ?? language;
}

/** Code as highlighted React nodes. Never HTML strings: the highlighter's tree becomes spans. */
export function highlighted(code: string, language: string | undefined): ReactNode {
  if (code.length > highlightLimit) return code;
  const name = language?.toLowerCase();
  const known = name === "svg" || name === "htm" ? "xml" : name;
  try {
    const tree = known && lowlight.registered(known) ? lowlight.highlight(known, code) : undefined;
    return tree ? nodes(tree) : code;
  } catch {
    return code;
  }
}

function nodes(parent: Root | Element): ReactNode[] {
  return parent.children.map((child: ElementContent | Root["children"][number], index) => {
    if (child.type === "text") return child.value;
    if (child.type !== "element") return null;
    const className = child.properties["className"];
    return (
      <span key={index} className={Array.isArray(className) ? className.join(" ") : undefined}>
        {nodes(child)}
      </span>
    );
  });
}

export interface CodeBlockProps {
  readonly code: string;
  readonly language?: string | undefined;
  /** Shown instead of the language name. */
  readonly label?: string;
  /** Still arriving: no Copy yet. */
  readonly partial?: boolean;
  /** Offer Copy. Off where the clipboard isn't reachable, such as a preview window. */
  readonly copyable?: boolean;
  readonly className?: string;
}

/** A fenced block of code: its language, a Copy button and selectable, highlighted source. */
export function CodeBlock(props: CodeBlockProps): ReactNode {
  const { code, language, partial } = props;
  const [copied, setCopied] = useState(false);
  const body = useMemo(() => highlighted(code.replace(/(?:\r\n|\r|\n)$/u, ""), language), [code, language]);
  const label = props.label ?? languageLabel(language);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 1600);
    return () => clearTimeout(timer);
  }, [copied]);
  const copy = () => {
    void navigator.clipboard.writeText(code.replace(/(?:\r\n|\r|\n)$/u, "")).then(() => setCopied(true), () => setCopied(false));
  };
  return (
    <figure className={cx("code-block", props.className)}>
      <figcaption className="code-block__bar">
        <span className="code-block__language">{label}</span>
        {!partial && props.copyable !== false && (
          <button type="button" className="code-block__copy" onClick={copy} aria-label={copied ? "Copied" : `Copy ${label}`}>
            {copied ? "Copied" : "Copy"}
          </button>
        )}
      </figcaption>
      <pre className="code-block__code" tabIndex={0} role="region" aria-label={`${label} code`}>
        <code className="hljs">{body}</code>
      </pre>
    </figure>
  );
}
