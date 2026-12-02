/**
 * Markdown prose as React elements. Nothing here sets HTML: raw HTML in a reply
 * shows as its source, remote images never load (the window's CSP refuses them
 * anyway), and links open only through the bridge's `openExternal`.
 */
import type { Definition, Nodes, Parents, PhrasingContent, RootContent } from "mdast";
import { fromMarkdown } from "mdast-util-from-markdown";
import { gfmFromMarkdown } from "mdast-util-gfm";
import { gfm } from "micromark-extension-gfm";
import { type ReactNode, useMemo } from "react";

import { cx } from "../../../ui/components/cx.ts";
import { CodeBlock } from "./CodeBlock.tsx";
import type { FileReference } from "@botto/core/presentation";

export function parseMarkdown(source: string) {
  return fromMarkdown(source, { extensions: [gfm()], mdastExtensions: [gfmFromMarkdown()] });
}

export interface MarkdownProps {
  readonly source: string;
  /** Files the source names, with offsets into `source`; each shows where it appears. */
  readonly references?: readonly FileReference[];
  /** Draws one inline file reference. Without it, a reference shows as its name. */
  readonly renderFile?: (reference: FileReference) => ReactNode;
  /** Leave out paragraphs that only name files, because the caller shows those files as cards. */
  readonly omitFileOnlyParagraphs?: boolean;
  /** Opens a web or mail link. Without it, links show as text. */
  readonly openLink?: (url: string) => void;
  readonly className?: string;
  /** Offer Copy on code blocks (the default). */
  readonly copyCode?: boolean;
}

const externalLink = /^(?:https?:|mailto:)/iu;

export function Markdown(props: MarkdownProps): ReactNode {
  const { source, references = [], renderFile, openLink } = props;
  // Each reference reads as one opaque run while Markdown parses, so autolinks,
  // emphasis and link syntax can't split a path. Offsets stay the same.
  const tree = useMemo(() => parseMarkdown(masked(source, references)), [source, references]);
  const definitions = useMemo(() => {
    const found = new Map<string, Definition>();
    const visit = (node: Nodes) => {
      if (node.type === "definition") found.set(node.identifier, node);
      if ("children" in node) for (const child of node.children) visit(child as Nodes);
    };
    visit(tree);
    return found;
  }, [tree]);

  const file = (reference: FileReference): ReactNode =>
    renderFile ? renderFile(reference) : <span className="md__file">{reference.attachment.name}</span>;

  const text = (value: string, node: Nodes): ReactNode => {
    const start = node.position?.start.offset;
    const end = node.position?.end.offset;
    if (start === undefined || end === undefined) return value;
    const inside = references.filter((reference) => reference.start >= start && reference.start < end);
    if (inside.length === 0) return value;
    const pieces: ReactNode[] = [];
    let cursor = 0;
    for (const reference of inside) {
      const at = value.indexOf(mask(reference, references), cursor);
      if (at === -1) continue;
      if (at > cursor) pieces.push(value.slice(cursor, at));
      pieces.push(<span key={reference.start}>{file(reference)}</span>);
      cursor = at + reference.end - reference.start;
    }
    if (cursor < value.length) pieces.push(value.slice(cursor));
    return pieces;
  };

  /** A paragraph such as `MEDIA:/a.png` on its own line: nothing but references and space. */
  const namesOnlyFiles = (node: Nodes): boolean => {
    const start = node.position?.start.offset;
    const end = node.position?.end.offset;
    if (start === undefined || end === undefined) return false;
    const inside = references.filter((reference) => reference.start >= start && reference.end <= end);
    if (inside.length === 0) return false;
    let rest = "";
    let cursor = start;
    for (const reference of inside) {
      rest += source.slice(cursor, reference.start);
      cursor = reference.end;
    }
    rest += source.slice(cursor, end);
    return rest.trim() === "";
  };

  const link = (url: string, children: ReactNode, key: number, title?: string | null): ReactNode => {
    if (!openLink || !externalLink.test(url)) return <span key={key}>{children}</span>;
    return (
      <a
        key={key}
        className="md__link"
        href={url}
        title={title ?? url}
        onClick={(event) => {
          event.preventDefault();
          openLink(url);
        }}
      >
        {children}
      </a>
    );
  };

  const children = (node: Parents): ReactNode[] => node.children.map((child, index) => render(child as RootContent, index));

  /** A tight list's items hold paragraphs that render without their own spacing. */
  const tight = (node: Parents): ReactNode[] =>
    node.children.map((child, index) =>
      child.type === "paragraph" ? <span key={index}>{children(child)}</span> : render(child as RootContent, index),
    );

  function render(node: RootContent | PhrasingContent, key: number): ReactNode {
    switch (node.type) {
      case "paragraph":
        if (props.omitFileOnlyParagraphs && namesOnlyFiles(node)) return null;
        return <p key={key}>{children(node)}</p>;
      case "heading": {
        const Tag = (["h3", "h4", "h5", "h6", "h6", "h6"] as const)[node.depth - 1] ?? "h6";
        return (
          <Tag key={key} className={`md__heading md__heading--${Math.min(node.depth, 4)}`}>
            {children(node)}
          </Tag>
        );
      }
      case "thematicBreak":
        return <hr key={key} />;
      case "blockquote":
        return <blockquote key={key}>{children(node)}</blockquote>;
      case "list": {
        const items = node.children.map((item, index) => (
          <li key={index} className={cx(item.checked != null && "md__task")}>
            {item.checked != null && (
              <input type="checkbox" checked={item.checked} disabled aria-label={item.checked ? "Done" : "Not done"} />
            )}
            {node.spread || item.spread ? children(item) : tight(item)}
          </li>
        ));
        return node.ordered ? (
          <ol key={key} start={node.start ?? undefined}>
            {items}
          </ol>
        ) : (
          <ul key={key}>{items}</ul>
        );
      }
      case "code":
        return <CodeBlock key={key} code={node.value} language={node.lang ?? undefined} copyable={props.copyCode !== false} />;
      case "html":
        // Raw HTML is never rendered in the window; it reads as what it is.
        return (
          <span key={key} className="md__source">
            {node.value}
          </span>
        );
      case "table": {
        const [head, ...body] = node.children;
        const align = (index: number) => {
          const value = node.align?.[index];
          return value ? `md__cell--${value}` : undefined;
        };
        return (
          <div key={key} className="md__table" tabIndex={0} role="group" aria-label="Table">
            <table>
              {head && (
                <thead>
                  <tr>
                    {head.children.map((cell, index) => (
                      <th key={index} className={align(index)} scope="col">
                        {children(cell)}
                      </th>
                    ))}
                  </tr>
                </thead>
              )}
              <tbody>
                {body.map((row, rowIndex) => (
                  <tr key={rowIndex}>
                    {row.children.map((cell, index) => (
                      <td key={index} className={align(index)}>
                        {children(cell)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
      }
      case "footnoteDefinition":
        return (
          <div key={key} className="md__footnote">
            <sup>{node.label ?? node.identifier}</sup> {tight(node)}
          </div>
        );
      case "definition":
        return null;
      case "text": {
        const value = text(node.value, node);
        return typeof value === "string" ? value : <span key={key}>{value}</span>;
      }
      case "emphasis":
        return <em key={key}>{children(node)}</em>;
      case "strong":
        return <strong key={key}>{children(node)}</strong>;
      case "delete":
        return <del key={key}>{children(node)}</del>;
      case "inlineCode":
        return (
          <code key={key} className="md__code">
            {node.value}
          </code>
        );
      case "break":
        return <br key={key} />;
      case "link":
        return link(node.url, children(node), key, node.title);
      case "image": {
        // A picture from the web stays a link; the window loads nothing remote.
        return link(node.url, node.alt || node.url, key, node.title);
      }
      case "linkReference":
      case "imageReference": {
        const definition = definitions.get(node.identifier);
        const label = node.type === "imageReference" ? node.alt || node.identifier : children(node);
        return definition ? link(definition.url, label, key, definition.title) : <span key={key}>{label}</span>;
      }
      case "footnoteReference":
        return (
          <sup key={key} className="md__footnote-ref">
            {node.label ?? node.identifier}
          </sup>
        );
      default:
        return null;
    }
  }

  return <div className={cx("md", props.className)}>{children(tree)}</div>;
}

/** One private-use character per reference, repeated over its span: unique, and plain text to Markdown. */
function mask(reference: FileReference, references: readonly FileReference[]): string {
  const index = references.indexOf(reference);
  return String.fromCharCode(0xe000 + (index % 6400)).repeat(reference.end - reference.start);
}

function masked(source: string, references: readonly FileReference[]): string {
  let result = "";
  let cursor = 0;
  for (const reference of references) {
    if (reference.start < cursor) continue;
    result += source.slice(cursor, reference.start) + mask(reference, references);
    cursor = reference.end;
  }
  return result + source.slice(cursor);
}
