/**
 * A button that opens a short menu of actions, such as a Space's Rename, Pin
 * and Archive. Arrow keys move, Enter chooses, Escape closes and returns focus.
 */
import { type ReactNode, useEffect, useId, useRef, useState } from "react";

import { Icon, type IconName } from "../icons.tsx";
import { cx } from "./cx.ts";

export interface MenuItem {
  readonly id: string;
  readonly label: string;
  readonly icon?: IconName;
  /** A checkmark, for a menu that picks one of several. */
  readonly checked?: boolean;
  /** Archive, Forget, Delete: drawn in the error colour. */
  readonly destructive?: boolean;
  readonly disabled?: boolean;
  readonly shortcut?: string;
  readonly onSelect: () => void;
}

export type MenuEntry = MenuItem | "separator";

export interface MenuButtonProps {
  /** The button's accessible name, such as "Actions for Garden plan". */
  readonly label: string;
  /** Visible text; without it the button shows only `icon`. */
  readonly text?: ReactNode;
  readonly icon?: IconName;
  readonly items: readonly MenuEntry[];
  /** Which edge of the button the menu lines up with. */
  readonly align?: "start" | "end";
  /** Opens upward, for a menu at the bottom of the window such as the composer's model menu. */
  readonly upward?: boolean;
  readonly className?: string;
  /** -1 keeps the button out of the Tab order, for a list that moves focus with the arrow keys. */
  readonly tabIndex?: number;
}

export function MenuButton(props: MenuButtonProps): ReactNode {
  const { label, text, icon = "more", items, align = "start", upward = false, className, tabIndex } = props;
  const [open, setOpen] = useState(false);
  // Which item takes focus on opening: ArrowUp opens on the last.
  const startAt = useRef(0);
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const menuId = useId();

  const enabled = () => [...(menu.current?.querySelectorAll<HTMLElement>('[role^="menuitem"]:not([disabled])') ?? [])];
  const focusAt = (index: number) => {
    const list = enabled();
    list[(index + list.length) % list.length]?.focus();
  };
  const close = (refocus = true) => {
    setOpen(false);
    if (refocus) button.current?.focus();
  };

  useEffect(() => {
    if (!open) return;
    focusAt(startAt.current);
    const outside = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!menu.current?.contains(target) && !button.current?.contains(target)) close(false);
    };
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
    // focusAt and close read refs only.
  }, [open]);

  return (
    <span className={cx("b-menu-anchor", className)}>
      <button
        ref={button}
        type="button"
        className={cx(text ? "b-chip" : "b-icon-button b-icon-button--plain b-icon-button--small", "b-menu-button")}
        aria-label={text ? undefined : label}
        title={text ? undefined : label}
        tabIndex={tabIndex}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => {
          startAt.current = 0;
          setOpen((value) => !value);
        }}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault();
            startAt.current = event.key === "ArrowUp" ? -1 : 0;
            setOpen(true);
          }
        }}
      >
        {text ?? <Icon name={icon} size={14} />}
        {text && <Icon name="chevronDown" size={12} />}
      </button>
      {open && (
        <div
          ref={menu}
          id={menuId}
          role="menu"
          aria-label={label}
          className={cx("b-menu", `b-menu--${align}`, upward && "b-menu--upward")}
          onKeyDown={(event) => {
            const list = enabled();
            const index = list.indexOf(document.activeElement as HTMLElement);
            if (event.key === "ArrowDown") focusAt(index + 1);
            else if (event.key === "ArrowUp") focusAt(index - 1);
            else if (event.key === "Home") focusAt(0);
            else if (event.key === "End") focusAt(list.length - 1);
            else if (event.key === "Escape") close();
            else if (event.key === "Tab") close(false);
            else return;
            if (event.key !== "Tab") event.preventDefault();
          }}
        >
          {items.map((item, index) =>
            item === "separator" ? (
              <hr key={`separator-${index}`} role="separator" />
            ) : (
              <button
                key={item.id}
                type="button"
                role={item.checked === undefined ? "menuitem" : "menuitemradio"}
                aria-checked={item.checked}
                tabIndex={-1}
                disabled={item.disabled}
                className={cx("b-menu__item", item.destructive && "is-destructive")}
                onClick={() => {
                  close();
                  item.onSelect();
                }}
              >
                <span className="b-menu__check" aria-hidden="true">
                  {item.checked && <Icon name="check" size={13} />}
                  {!item.checked && item.icon && <Icon name={item.icon} size={14} />}
                </span>
                <span className="b-menu__label">{item.label}</span>
                {item.shortcut && <span className="b-menu__shortcut">{item.shortcut}</span>}
              </button>
            ),
          )}
        </div>
      )}
    </span>
  );
}
