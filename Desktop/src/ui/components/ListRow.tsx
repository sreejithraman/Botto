/** Rows and tiles: the two ways Botto lists Spaces, files and notes. */
import { type ButtonHTMLAttributes, type DragEvent, type ReactNode, type Ref, useId } from "react";

import { cx } from "./cx.ts";
import { Dot } from "./Marks.tsx";

export interface ListRowProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "title"> {
  readonly title: string;
  readonly subtitle?: ReactNode;
  /** A face, file kind or icon before the text. */
  readonly leading?: ReactNode;
  /** A time, tag or menu after the text. */
  readonly trailing?: ReactNode;
  /** Something new here. Shown as an orange dot and said as "unread". */
  readonly unread?: boolean;
  /** This row is the place the window shows. */
  readonly current?: boolean;
  readonly ref?: Ref<HTMLButtonElement>;
}

/** One pressable row with a title, an optional two-line subtitle, and marks at either end. */
export function ListRow(props: ListRowProps): ReactNode {
  const { title, subtitle, leading, trailing, unread = false, current = false, className, type = "button", ...rest } = props;
  const id = useId();
  // The row is named by its title (and "unread"); its subtitle and trailing marks describe it.
  return (
    <button
      {...rest}
      type={type}
      className={cx("b-row", leading !== undefined && "b-row--leading", current && "is-current", className)}
      aria-current={current ? "page" : undefined}
      aria-label={unread ? `${title}, unread` : title}
      aria-describedby={[subtitle && `${id}-subtitle`, trailing && `${id}-trailing`].filter(Boolean).join(" ") || undefined}
    >
      {leading !== undefined && <span className="b-row__leading">{leading}</span>}
      <span className="b-row__text">
        <span className="b-row__title">{title}</span>
        {subtitle && (
          <span id={`${id}-subtitle`} className="b-row__subtitle">
            {subtitle}
          </span>
        )}
      </span>
      <span className="b-row__trailing">
        {trailing && <span id={`${id}-trailing`}>{trailing}</span>}
        {unread && <Dot />}
      </span>
    </button>
  );
}

export interface TileProps {
  readonly title: string;
  readonly preview?: ReactNode;
  /** The face for the Main Space's hero tile. */
  readonly face?: ReactNode;
  /** A small label above the title, such as "Main Space". */
  readonly kicker?: string;
  /** Marks along the bottom: a status tag, a pin, a time. */
  readonly footer?: ReactNode;
  readonly unread?: boolean;
  /** The big raised tile that spans two columns and rows. */
  readonly hero?: boolean;
  readonly current?: boolean;
  readonly onOpen: () => void;
  /** A row-actions menu shown on hover and focus. */
  readonly menu?: ReactNode;
  readonly headingLevel?: 2 | 3;
  /** Makes the card draggable, from anywhere it opens. */
  readonly onDragStart?: (event: DragEvent<HTMLButtonElement>) => void;
}

/**
 * A Space as a card. The whole card opens it; the title is the button, so the
 * card reads as one link with its preview as description.
 */
export function Tile(props: TileProps): ReactNode {
  const { title, preview, face, kicker, footer, unread = false, hero = false, current = false, onOpen, menu, onDragStart } = props;
  const Heading = props.headingLevel === 2 ? "h2" : "h3";
  return (
    <div className={cx("b-tile", hero && "b-tile--hero", current && "is-current")}>
      {face && <div className="b-tile__face">{face}</div>}
      {kicker && <p className="b-tile__kicker">{kicker}</p>}
      <Heading className="b-tile__title">
        <button
          type="button"
          className="b-tile__open"
          onClick={onOpen}
          {...(onDragStart ? { draggable: true, onDragStart } : {})}
          aria-label={unread ? `${title}, unread` : undefined}
          aria-current={current ? "page" : undefined}
        >
          {title}
        </button>
      </Heading>
      {preview && <p className="b-tile__preview">{preview}</p>}
      <div className="b-tile__footer">
        {footer}
        {unread && <Dot />}
      </div>
      {menu && <div className="b-tile__menu">{menu}</div>}
    </div>
  );
}
