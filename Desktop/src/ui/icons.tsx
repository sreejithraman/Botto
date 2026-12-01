/**
 * Botto's small line icons, drawn on a 16-unit grid with round caps, so they
 * sit with Allo’s rounded display text. Decorative: pair each with a visible or accessible label.
 */
import type { ReactNode } from "react";

const paths = {
  home: "M2.5 7.2 8 2.8l5.5 4.4V13a.8.8 0 0 1-.8.8H10V10H6v3.8H3.3a.8.8 0 0 1-.8-.8z",
  search: "M7.2 12.2a5 5 0 1 0 0-10 5 5 0 0 0 0 10zM10.8 10.8 14 14",
  phone: "M5 1.8h6a1 1 0 0 1 1 1v10.4a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V2.8a1 1 0 0 1 1-1zM7 12.2h2",
  plus: "M8 3v10M3 8h10",
  arrowUp: "M8 13V3M3.8 7.2 8 3l4.2 4.2",
  arrowUpRight: "M5 11l6-6M6 5h5v5",
  stop: "M5 5h6v6H5z",
  pin: "M9.8 2.5 13.5 6.2l-2 .6-2.3 2.3.3 2.9-1.2 1.2L5.7 10.6 2.8 13.5M5.7 10.6 3.1 8l1.2-1.2 2.9.3 2.3-2.3z",
  more: "M3.5 8h.01M8 8h.01M12.5 8h.01",
  file: "M4 1.8h5l3 3v9.4H4zM9 1.8v3h3",
  check: "M3.2 8.4 6.4 11.5l6.4-7",
  close: "M4 4l8 8M12 4l-8 8",
  chevronDown: "M4 6.2 8 10l4-3.8",
  chevronLeft: "M9.8 3.8 6 8l3.8 4.2",
  chevronRight: "M6.2 3.8 10 8l-3.8 4.2",
  question: "M6.2 6.2a1.9 1.9 0 1 1 2.6 1.8c-.5.2-.8.6-.8 1.1v.4M8 11.6h.01",
  alert: "M8 4.5v4.2M8 11.4h.01",
  grid: "M2.5 2.5h4.5V7H2.5zM9 2.5h4.5V7H9zM2.5 9h4.5v4.5H2.5zM9 9h4.5v4.5H9z",
  settings: "M2.5 5h6.5M12 5h1.5M2.5 11h1.5M7 11h6.5M10.5 3.5v3M5.5 9.5v3",
  compose: "M8.2 2.6H4.1a1.5 1.5 0 0 0-1.5 1.5v7.8a1.5 1.5 0 0 0 1.5 1.5h7.8a1.5 1.5 0 0 0 1.5-1.5V7.8M12.2 2.2l1.6 1.6-5.6 5.6-2.2.6.6-2.2z",
  sidebar: "M3 3.2h10a1.3 1.3 0 0 1 1.3 1.3v7a1.3 1.3 0 0 1-1.3 1.3H3a1.3 1.3 0 0 1-1.3-1.3v-7A1.3 1.3 0 0 1 3 3.2zM6.2 3.2v9.6",
  sparkle: "M8 2.2c.4 2.8 1.3 3.7 4 4-2.7.4-3.6 1.3-4 4-.4-2.7-1.3-3.6-4-4 2.7-.3 3.6-1.2 4-4z",
} as const;

export type IconName = keyof typeof paths;

export function Icon(props: { readonly name: IconName; readonly size?: number; readonly className?: string }): ReactNode {
  const { name, size = 16, className } = props;
  const dotted = name === "more" || name === "question" || name === "alert";
  return (
    <svg
      className={className ? `b-icon ${className}` : "b-icon"}
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth={dotted ? 1.9 : 1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d={paths[name]} />
    </svg>
  );
}

export const iconNames = Object.keys(paths) as IconName[];
