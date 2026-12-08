import { type ReactNode, useMemo, useState } from "react";
import {
  artifactTextPreviewBytes, codeLanguageOf, csvRows, sizeLabel, tableSeparator, type ArtifactTextPreview, type TextPreviewKind,
} from "@botto/core/presentation";

import { Segmented } from "../../../../ui/components/Marks.tsx";
import { highlighted, languageLabel } from "../../replies/CodeBlock.tsx";
import { Markdown } from "../../replies/Markdown.tsx";

export function TextPreview({ name, mimeType, byteCount, kind, preview }: {
  readonly name: string;
  readonly mimeType: string;
  readonly byteCount: number;
  readonly kind: TextPreviewKind;
  readonly preview: ArtifactTextPreview;
}): ReactNode {
  const { text, truncated, source } = preview;
  const separator = tableSeparator(name, mimeType);
  const rows = useMemo(() => {
    if (kind !== "table" || truncated) return undefined;
    const cells = csvRows(text, separator);
    const count = cells.reduce((total, row) => total + row.length, 0);
    return count <= 4_000 && cells.every((row) => row.length <= 64) ? cells : undefined;
  }, [kind, separator, text, truncated]);
  const [view, setView] = useState<"rendered" | "source">("rendered");
  const format = kind === "markdown" ? "Page" : rows !== undefined ? "Table" : source !== undefined ? "Formatted" : undefined;
  const language = kind === "markdown" ? "markdown" : codeLanguageOf(name);
  const shownSize = sizeLabel(artifactTextPreviewBytes);
  const fullSize = sizeLabel(byteCount);
  return (
    <div className="viewer__text">
      {truncated && (
        <p className="viewer__preview-limit" role="status">
          Showing {fullSize && fullSize !== shownSize ? `about ${shownSize} of ${fullSize}` : "the first 64 KiB"}.
          {" "}Close this preview and choose Save… in the reply to keep the full file.
        </p>
      )}
      {format && (
        <Segmented
          label="View"
          value={view}
          onChange={(next) => setView(next as "rendered" | "source")}
          options={[
            { value: "rendered", label: format },
            { value: "source", label: "Source" },
          ]}
        />
      )}
      {kind === "markdown" && view === "rendered" ? (
        <article className="viewer__page">
          <Markdown source={text} className="viewer__markdown" copyCode={false} />
        </article>
      ) : rows !== undefined && view === "rendered" ? (
        <Table rows={rows} />
      ) : (
        <Source text={view === "source" ? source ?? text : text} language={language}
          truncated={truncated} numbered={source === undefined || view === "source"} />
      )}
    </div>
  );
}

function Source({ text, language, truncated, numbered }: {
  readonly text: string;
  readonly language: string | undefined;
  readonly truncated: boolean;
  readonly numbered: boolean;
}): ReactNode {
  const numbers = useMemo(() => {
    if (!numbered) return undefined;
    const lineCount = text.split(/\r\n|\r|\n/u).length - (/[\r\n]$/u.test(text) ? 1 : 0);
    const limit = language === "markdown" ? Math.min(lineCount, 20_000) : lineCount;
    return Array.from({ length: limit }, (_, index) => `${index + 1}\n`).join("");
  }, [language, numbered, text]);
  // A prefix can end in the middle of a token; preserve its plain source.
  const body = useMemo(() => truncated ? text : highlighted(text, language), [text, language, truncated]);
  return (
    <div className="viewer__source">
      <div className="viewer__source-scroll" role="region" aria-label={`${languageLabel(language ?? "text")} source`} tabIndex={0}>
        {numbers !== undefined && <pre className="viewer__gutter" aria-hidden="true">{numbers}</pre>}
        <pre className="viewer__code">
          <code className="hljs">{body}</code>
        </pre>
      </div>
    </div>
  );
}

function Table({ rows }: { readonly rows: readonly string[][] }): ReactNode {
  const [head, ...body] = rows;
  if (!head) return <p className="viewer__problem">This table is empty.</p>;
  const numeric = head.map((_, column) => body.length > 0 &&
    body.every((row) => /^-?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/iu.test(row[column]?.trim() ?? "")));
  return (
    <div className="viewer__table" role="region" aria-label="Table" tabIndex={0}>
      <table>
        <thead>
          <tr>
            {head.map((cell, index) => (
              <th key={index} scope="col" data-numeric={numeric[index]}>
                {cell}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {body.map((row, rowIndex) => (
            <tr key={rowIndex}>
              {row.map((cell, index) => (
                <td key={index} data-numeric={numeric[index]}>{cell}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
