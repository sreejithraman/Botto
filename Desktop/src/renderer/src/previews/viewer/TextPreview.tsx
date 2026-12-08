import { type ReactNode, useMemo, useState } from "react";
import { artifactTextPreviewNotice, codeLanguageOf, csvRows, extensionOf, type TextPreviewKind } from "@botto/core/presentation";

import { Segmented } from "../../../../ui/components/Marks.tsx";
import { highlighted, languageLabel } from "../../replies/CodeBlock.tsx";
import { Markdown } from "../../replies/Markdown.tsx";

export function TextPreview({ name, kind, text, truncated }: {
  readonly name: string;
  readonly kind: TextPreviewKind;
  readonly text: string;
  readonly truncated: boolean;
}): ReactNode {
  const separator = extensionOf(name) === "tsv" ? "\t" : ",";
  const rows = useMemo(() => {
    if (kind !== "table" || truncated) return undefined;
    const cells = csvRows(text, separator);
    const count = cells.reduce((total, row) => total + row.length, 0);
    return count <= 4_000 && cells.every((row) => row.length <= 64) ? cells : undefined;
  }, [kind, separator, text, truncated]);
  const rendered = kind === "markdown" || rows !== undefined;
  const [view, setView] = useState<"rendered" | "source">("rendered");
  const language = kind === "markdown" ? "markdown" : codeLanguageOf(name);
  return (
    <div className="viewer__text">
      {truncated && <p className="viewer__preview-limit" role="status">{artifactTextPreviewNotice}</p>}
      {rendered && (
        <Segmented
          label="View"
          value={view}
          onChange={(next) => setView(next as "rendered" | "source")}
          options={[
            { value: "rendered", label: rows === undefined ? "Page" : "Table" },
            { value: "source", label: "Source" },
          ]}
        />
      )}
      {rendered && view === "rendered" ? (
        rows === undefined ? (
          <article className="viewer__page">
            <Markdown source={text} className="viewer__markdown" copyCode={false} />
          </article>
        ) : <Table rows={rows} />
      ) : (
        <Source text={text} language={language} truncated={truncated} />
      )}
    </div>
  );
}

function Source({ text, language, truncated }: {
  readonly text: string;
  readonly language: string | undefined;
  readonly truncated: boolean;
}): ReactNode {
  const numbers = useMemo(() => {
    const lineCount = text.split(/\r\n|\r|\n/u).length;
    const limit = language === "markdown" ? Math.min(lineCount, 20_000) : lineCount;
    return Array.from({ length: limit }, (_, index) => `${index + 1}\n`).join("");
  }, [language, text]);
  const body = useMemo(() => truncated ? text : highlighted(text, language), [text, language, truncated]);
  return (
    <div className="viewer__source" role="region" aria-label={`${languageLabel(language ?? "text")} source`} tabIndex={0}>
      <pre className="viewer__gutter" aria-hidden="true">{numbers}</pre>
      <pre className="viewer__code">
        <code className="hljs">{body}</code>
      </pre>
    </div>
  );
}

function Table({ rows }: { readonly rows: readonly string[][] }): ReactNode {
  const [head, ...body] = rows;
  if (!head) return <p className="viewer__problem">This table is empty.</p>;
  return (
    <div className="viewer__table" role="region" aria-label="Table" tabIndex={0}>
      <table>
        <thead>
          <tr>
            {head.map((cell, index) => (
              <th key={index} scope="col">
                {cell}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {body.map((row, rowIndex) => (
            <tr key={rowIndex}>
              {row.map((cell, index) => (
                <td key={index}>{cell}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
