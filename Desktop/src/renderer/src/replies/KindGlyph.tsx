import type { ReactNode } from "react";

import { cx } from "../../../ui/components/cx.ts";
import type { PreviewKind } from "@botto/core/presentation";

/** The little picture of a file's kind on its card. Drawn, never the file itself. */
export function KindGlyph(props: { readonly kind: PreviewKind; readonly large?: boolean }): ReactNode {
  return (
    <span className={cx("kind-glyph", `kind-glyph--${props.kind}`, props.large && "kind-glyph--large")} aria-hidden="true">
      <svg viewBox="0 0 16 16" width={props.large ? 20 : 14} height={props.large ? 20 : 14}>
        <path d={glyphPaths[props.kind]} fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </span>
  );
}

const page = "M4 1.8h5l3 3v9.4H4zM9 1.8v3h3";
const glyphPaths: Readonly<Record<PreviewKind, string>> = {
  image: "M2.5 3h11v10h-11zM2.5 11l3.3-3.3 2.7 2.7 1.8-1.8 3.2 3.2M10.6 5.8h.01",
  pdf: `${page}M6 9.2h4M6 11.4h2.6`,
  html: "M2.5 3h11v10h-11zM2.5 5.8h11M4.4 4.4h.01M6 4.4h.01",
  svg: "M3 12.5 7 3.5l2 4 1.5-2 2.5 7zM3 12.5h10",
  markdown: `${page}M6 8.2h4.2M6 10.2h4.2M6 12.2h2.6`,
  code: "M5.6 4.6 2.4 8l3.2 3.4M10.4 4.6 13.6 8l-3.2 3.4M8.9 3.4 7.1 12.6",
  json: "M5.6 4.6 2.4 8l3.2 3.4M10.4 4.6 13.6 8l-3.2 3.4M8.9 3.4 7.1 12.6",
  table: `${page}M6 8.2h4.2M6 10.2h4.2M6 12.2h4.2`,
  text: `${page}M6 8.2h4.2M6 10.2h4.2M6 12.2h4.2`,
  none: page,
};
