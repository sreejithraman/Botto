/**
 * Botto's design tokens: the one source for colour, type, spacing, radius,
 * elevation and motion on desktop. `tokens.css` and `tokens.json` are generated
 * from this file (`npm test -- -u` rewrites them; a plain run fails when they
 * drift). The design language and where platforms differ:
 * docs/design/README.md.
 *
 * Names are platform neutral so the iPhone and iPad app can mirror them in
 * SwiftUI: `color.inkSecondary` here is `--color-ink-secondary` in CSS and
 * `Color.bottoInkSecondary` in Swift. Colours that already exist as iOS assets
 * name that asset in `asset`, and keep its values.
 */

export interface ColorToken {
  readonly light: string;
  readonly dark: string;
  /** Under Increase Contrast, when it differs. */
  readonly lightContrast?: string;
  readonly darkContrast?: string;
  /** The iOS asset in App/Resources/Assets.xcassets that holds the same colour. */
  readonly asset?: string;
  readonly use: string;
}

const c = (light: string, dark: string, use: string, extra: Partial<ColorToken> = {}): ColorToken => ({
  light,
  dark,
  use,
  ...extra,
});

export const color = {
  paper: c("#FBF9F4", "#131211", "The window and page ground: warm paper.", { asset: "BottoPaper" }),
  surface: c("#F1EEE9", "#22211F", "Quiet fills: Space tiles, fields, chips, segmented tracks.", { asset: "BottoSurface" }),
  surfaceStrong: c("#E9E6DE", "#2D2B28", "A surface under the pointer or pressed; disabled send."),
  raised: c("#FFFFFF", "#2A2826", "Things that float: speech bubbles, the composer, menus, sheets, the Main Space tile."),
  ink: c("#1F1F1C", "#F2EEE8", "Primary text and icons."),
  inkSecondary: c("#64605A", "#B2ACA3", "Supporting text: previews, descriptions."),
  inkTertiary: c("#736E66", "#9B958B", "Hints, timestamps, placeholders. Large or non-essential text only."),
  line: c("rgba(31, 31, 28, 0.14)", "rgba(242, 238, 232, 0.14)", "Field borders and dividers you should notice."),
  lineSubtle: c("rgba(31, 31, 28, 0.08)", "rgba(242, 238, 232, 0.08)", "Hairlines: the toolbar edge, list separators."),
  action: c("#A84000", "#FF8C70", "Action orange: the one primary action, links, focus rings, badges.", {
    asset: "AccentColor",
    lightContrast: "#8F3300",
    darkContrast: "#FFA68A",
  }),
  actionPressed: c("#8F3300", "#FFA68A", "The primary action under the pointer or pressed.", { asset: "BottoPressedAction" }),
  onAction: c("#FFFFFF", "#000000", "Text and icons on action orange.", { asset: "BottoOnAction" }),
  selection: c("#F6E3D9", "#452921", "Peach: Needs-you cards, the bot speaking about a problem, text selection.", {
    asset: "BottoSelection",
  }),
  selectionLine: c("rgba(168, 64, 0, 0.35)", "rgba(255, 140, 112, 0.35)", "The edge of a peach card."),
  onSelection: c("#A84000", "#FF8C70", "Orange text on peach: a Needs-you card's kicker and answers."),
  outgoing: c("#1F1F1C", "#E0DBD1", "The person's own message bubble.", { asset: "BottoOutgoing" }),
  onOutgoing: c("#FFFFFF", "#000000", "Text in the person's own bubble.", { asset: "BottoOnOutgoing" }),
  error: c("#A61F1F", "#FF6961", "Errors you can fix: a failed field, a refused save.", {
    asset: "BottoError",
    darkContrast: "#FF7F78",
  }),
  running: c("#2E7A47", "#73CC85", "Working and connected: the phone dot, a done check."),
  scrim: c("rgba(40, 30, 20, 0.30)", "rgba(0, 0, 0, 0.55)", "Behind a sheet or dialog."),
  code: c("rgba(31, 31, 28, 0.07)", "rgba(242, 238, 232, 0.08)", "Behind inline code and commands."),
  halo: c("rgba(255, 150, 90, 0.30)", "rgba(255, 140, 112, 0.18)", "The warm glow behind the bot's big face."),
} as const satisfies Record<string, ColorToken>;

export type ColorName = keyof typeof color;

/**
 * Allo by Josh Puckett (SIL OFL 1.1, LICENSES/Allo.txt), bundled. One variable
 * file is drawn as two families at two roundnesses (its `ROND` axis, 0–100):
 * rounder and warmer for display text, calmer for reading text and controls.
 * Weight and optical size follow the text.
 */
export const typeface = {
  name: "Allo",
  version: "1.1.1",
  file: "AlloVariable.woff2",
  display: { family: "Allo Display", rond: 100 },
  text: { family: "Allo Text", rond: 25 },
} as const;

export const font = {
  /** Allo, rounder: titles, the greeting, buttons that speak for the bot. */
  display: '"Allo Display", ui-rounded, -apple-system, BlinkMacSystemFont, system-ui, sans-serif',
  /** Allo, calmer: reading text and controls. */
  text: '"Allo Text", -apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif',
  /** SF Mono: commands, paths, code. */
  mono: 'ui-monospace, "SF Mono", SFMono-Regular, Menlo, monospace',
} as const;

export interface TypeToken {
  readonly family: keyof typeof font;
  /** CSS pixels on desktop. iOS uses the Dynamic Type style of the same name. */
  readonly size: number;
  readonly lineHeight: number;
  readonly weight: number;
  readonly tracking?: number;
  readonly use: string;
}

const t = (
  family: TypeToken["family"],
  size: number,
  lineHeight: number,
  weight: number,
  use: string,
  tracking?: number,
): TypeToken => ({ family, size, lineHeight, weight, use, ...(tracking === undefined ? {} : { tracking }) });

/** Named after iOS text styles so each maps onto Dynamic Type. */
export const type = {
  largeTitle: t("display", 34, 1.08, 800, "The bot's greeting on Home; a full-screen problem.", -0.015),
  title1: t("display", 26, 1.15, 800, "Empty-state titles; the Main Space tile.", -0.01),
  title2: t("display", 20, 1.2, 750, "Sheet and dialog titles."),
  title3: t("display", 17, 1.25, 750, "Section headings; a Needs-you card's question."),
  headline: t("display", 15, 1.3, 700, "Space titles in tiles and the toolbar; large buttons."),
  body: t("text", 15, 1.55, 400, "Conversation prose and long reading."),
  callout: t("text", 14, 1.45, 400, "The default for UI text, fields and rows."),
  subheadline: t("text", 13, 1.4, 400, "Previews and descriptions under a title."),
  footnote: t("text", 12, 1.35, 600, "Kickers, tags, file names."),
  caption: t("text", 11, 1.3, 500, "Timestamps, keyboard hints."),
  code: t("mono", 12.5, 1.45, 400, "Commands and paths."),
} as const satisfies Record<string, TypeToken>;

export type TypeName = keyof typeof type;

/** A 4-point grid. The key is the step; the value is CSS pixels (iOS points). */
export const space = {
  0: 0,
  0.5: 2,
  1: 4,
  1.5: 6,
  2: 8,
  3: 12,
  4: 16,
  5: 20,
  6: 24,
  8: 32,
  10: 40,
  12: 48,
  16: 64,
} as const;

export const radius = {
  /** Menu items, inline code, keyboard hints. */
  small: 8,
  /** Fields, icon buttons, file kinds. */
  medium: 12,
  /** Command boxes, list rows, toasts' corners when not a pill. */
  large: 16,
  /** Cards and tiles: Needs-you cards, Space tiles, speech bubbles. */
  card: 22,
  /** Big floating frames: the composer, sheets. */
  sheet: 26,
  /** The iPad's rail and its sidebar: one continuous radius that holds through the morph (W6-D8). */
  floatingTouch: 32,
  /** Buttons, chips, tags, badges. */
  pill: 999,
} as const;

export interface ElevationToken {
  readonly light: string;
  readonly dark: string;
  readonly use: string;
}

export const elevation = {
  1: {
    light: "0 1px 2px rgba(60, 40, 20, 0.06), 0 0 0 1px rgba(31, 31, 28, 0.05)",
    dark: "0 0 0 1px rgba(242, 238, 232, 0.06)",
    use: "Resting raised controls: keyboard hints, the chosen segment, buttons on peach.",
  },
  2: {
    light: "0 10px 28px -12px rgba(60, 40, 20, 0.22), 0 2px 6px rgba(60, 40, 20, 0.06)",
    dark: "0 14px 34px -14px rgba(0, 0, 0, 0.7), 0 0 0 1px rgba(242, 238, 232, 0.06)",
    use: "Floating content: speech bubbles, the composer, the Main Space tile, toasts.",
  },
  3: {
    light: "0 36px 80px -24px rgba(50, 30, 10, 0.38), 0 10px 28px rgba(50, 30, 10, 0.12)",
    dark: "0 40px 90px -20px rgba(0, 0, 0, 0.8), 0 0 0 1px rgba(242, 238, 232, 0.08)",
    use: "Above everything: menus, sheets, dialogs.",
  },
} as const satisfies Record<number, ElevationToken>;

/** Durations in milliseconds. Under Reduce Motion, movement stops and only fades remain. */
export const motion = {
  duration: {
    quick: 150,
    standard: 220,
    slow: 320,
  },
  easing: {
    /** Most changes: settles without overshoot. */
    standard: "cubic-bezier(0.2, 0, 0, 1)",
    /** Things arriving: a sheet, a toast, a card. A small overshoot. */
    arrive: "cubic-bezier(0.2, 0.9, 0.3, 1.1)",
    /** Things leaving. */
    leave: "cubic-bezier(0.4, 0, 1, 1)",
  },
} as const;

/** Fixed sizes the layout shares. */
export const layout = {
  /** The window toolbar's height. */
  toolbar: 52,
  /** The sidebar of Home and Spaces, open: a panel floating inset from the window's left edge. */
  sidebar: 272,
  /** The same surface as a rail of pinned Spaces. */
  rail: 56,
  /** How far the rail floats from the window's left edge. */
  railInset: 12,
  /** Room a Space's floating header takes at the top of its content. */
  spaceHeader: 112,
  /** The widest a conversation column reads. */
  readingColumn: 720,
  /** The widest Home grows. */
  homeColumn: 1000,
  /** The minimum hit target for a pointer control. iOS uses 44. */
  target: 28,
} as const;

export const tokens = { color, typeface, font, type, space, radius, elevation, motion, layout } as const;
