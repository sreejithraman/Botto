/**
 * The preview window's page. It runs with no preload and no bridge, in a
 * session of its own that reaches nothing but this window's file (ADR 0004).
 * HTML and SVG run in a sandboxed frame with an opaque origin; pictures and
 * PDFs draw as themselves; text, code, Markdown and tables read as text.
 */
import { type ReactNode, useEffect, useMemo, useState } from "react";

import { type PreviewMeta, previewPaths } from "../../../../contract/preview.ts";
import { Segmented } from "../../../../ui/components/Marks.tsx";
import { highlighted, languageLabel } from "../../replies/CodeBlock.tsx";
import { KindGlyph } from "../../replies/KindGlyph.tsx";
import { codeLanguageOf, extensionOf, kindLabels, type PreviewKind, previewKind, sizeLabel } from "@botto/core/presentation";
import { Markdown } from "../../replies/Markdown.tsx";
import { csvRows } from "@botto/core/presentation";

type Loaded =
  | { readonly state: "loading" }
  | { readonly state: "failed"; readonly message: string }
  | { readonly state: "ready"; readonly meta: PreviewMeta; readonly text?: string };

const fileURL = previewPaths.file.slice(1);
/** The file under its own name, for viewers that show the URL's last part. */
const namedFileURL = (name: string) => `${fileURL}/${encodeURIComponent(name)}`;

async function fetchOK(url: string): Promise<Response> {
  const response = await fetch(url);
  if (!response.ok) throw new Error("This preview didn’t load. Close it and open the file again.");
  return response;
}

export function PreviewViewer(): ReactNode {
  const [loaded, setLoaded] = useState<Loaded>({ state: "loading" });
  useEffect(() => {
    // Escape closes the preview, as Quick Look does. Keys inside an HTML page stay with the page.
    const close = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.metaKey && !event.ctrlKey && !event.altKey) window.close();
    };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, []);
  useEffect(() => {
    let live = true;
    void (async () => {
      try {
        const meta = (await (await fetchOK(previewPaths.meta.slice(1))).json()) as PreviewMeta;
        document.title = meta.title;
        document.documentElement.dataset["os"] = meta.os;
        let text: string | undefined;
        if (meta.kind === "text") {
          const bytes = await (await fetchOK(fileURL)).arrayBuffer();
          try {
            text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
          } catch {
            throw new Error("This file isn’t text Botto can read. Save it from the conversation to open it.");
          }
        }
        if (live) setLoaded(text === undefined ? { state: "ready", meta } : { state: "ready", meta, text });
      } catch (error) {
        if (live) setLoaded({ state: "failed", message: error instanceof Error ? error.message : "This preview didn’t load." });
      }
    })();
    return () => {
      live = false;
    };
  }, []);

  if (loaded.state === "loading") return <main className="viewer viewer--loading" aria-busy="true" />;
  if (loaded.state === "failed") {
    return (
      <main className="viewer">
        <p className="viewer__problem" role="alert">
          {loaded.message}
        </p>
      </main>
    );
  }
  const { meta, text } = loaded;
  const kind = previewKind(meta.name, meta.mimeType);
  return (
    <main className={`viewer viewer--${meta.kind}`}>
      <Header meta={meta} kind={kind} />
      <div className="viewer__body">
        <Body meta={meta} kind={kind} text={text} />
      </div>
    </main>
  );
}

function Header(props: { readonly meta: PreviewMeta; readonly kind: PreviewKind }): ReactNode {
  const { meta, kind } = props;
  const size = sizeLabel(meta.byteCount);
  const isolated = meta.kind === "html" || meta.kind === "svg";
  return (
    <header className="viewer__head">
      <KindGlyph kind={kind} large />
      <div className="viewer__title">
        <h1>{meta.title}</h1>
        <p>{size ? `${kindLabels[kind]} · ${size}` : kindLabels[kind]}</p>
      </div>
      {isolated && (
        <p className="viewer__note">
          <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
            <path d="M8 1.8 13 3.6v4c0 3-2.1 5.2-5 6.6-2.9-1.4-5-3.6-5-6.6v-4zM5.8 8l1.6 1.6 3-3.2" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          Runs on its own and offline. It can’t reach the internet or your {meta.os === "darwin" ? "Mac" : "computer"}.
        </p>
      )}
    </header>
  );
}

function Body(props: { readonly meta: PreviewMeta; readonly kind: PreviewKind; readonly text: string | undefined }): ReactNode {
  const { meta, kind, text } = props;
  switch (meta.kind) {
    case "html":
    case "svg":
      // HTML may run its own scripts; a drawing runs none.
      return (
        <iframe
          className="viewer__frame"
          title={meta.title}
          src={fileURL}
          sandbox={meta.kind === "html" ? "allow-scripts" : ""}
          referrerPolicy="no-referrer"
        />
      );
    case "pdf":
      return <iframe className="viewer__frame viewer__frame--pdf" title={meta.title} src={namedFileURL(meta.name)} />;
    case "image":
      return <Picture meta={meta} />;
    case "text":
      return <TextBody name={meta.name} kind={kind} text={text ?? ""} />;
  }
}

function Picture(props: { readonly meta: PreviewMeta }): ReactNode {
  const [actual, setActual] = useState(false);
  return (
    <button
      type="button"
      className={`viewer__picture${actual ? " viewer__picture--actual" : ""}`}
      aria-label={actual ? "Fit to window" : "Show actual size"}
      onClick={() => setActual(!actual)}
    >
      <img src={fileURL} alt={props.meta.name} />
    </button>
  );
}

function TextBody(props: { readonly name: string; readonly kind: PreviewKind; readonly text: string }): ReactNode {
  const { name, kind, text } = props;
  const table = ["csv", "tsv"].includes(extensionOf(name));
  const rendered = kind === "markdown" || table;
  const [view, setView] = useState<"rendered" | "source">("rendered");
  const language = kind === "markdown" ? "markdown" : codeLanguageOf(name);
  return (
    <div className="viewer__text">
      {rendered && (
        <Segmented
          label="View"
          value={view}
          onChange={(next) => setView(next as "rendered" | "source")}
          options={[
            { value: "rendered", label: table ? "Table" : "Page" },
            { value: "source", label: "Source" },
          ]}
        />
      )}
      {rendered && view === "rendered" ? (
        kind === "markdown" ? (
          <article className="viewer__page">
            <Markdown source={text} className="viewer__markdown" copyCode={false} />
          </article>
        ) : (
          <Table text={text} separator={extensionOf(name) === "tsv" ? "\t" : ","} />
        )
      ) : (
        <Source text={text} language={language} />
      )}
    </div>
  );
}

const lineLimit = 20_000;

function Source(props: { readonly text: string; readonly language: string | undefined }): ReactNode {
  const { text, language } = props;
  const lines = useMemo(() => text.split(/\r\n|\r|\n/u), [text]);
  const body = useMemo(() => highlighted(text, language), [text, language]);
  return (
    <div className="viewer__source" role="region" aria-label={`${languageLabel(language ?? "text")} source`} tabIndex={0}>
      <pre className="viewer__gutter" aria-hidden="true">
        {lines.slice(0, lineLimit).map((_, index) => `${index + 1}\n`)}
      </pre>
      <pre className="viewer__code">
        <code className="hljs">{body}</code>
      </pre>
    </div>
  );
}

function Table(props: { readonly text: string; readonly separator: string }): ReactNode {
  const rows = useMemo(() => csvRows(props.text, props.separator).slice(0, 2_001), [props.text, props.separator]);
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
