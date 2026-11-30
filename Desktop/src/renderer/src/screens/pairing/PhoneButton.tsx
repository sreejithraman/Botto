/** The toolbar's way to pair a phone, from every place in the window. */
import type { ReactNode } from "react";

import { cx } from "../../../../ui/components/cx.ts";
import { Icon } from "../../../../ui/icons.tsx";
import { useShell } from "../../../../ui/shell/index.ts";
import { pairPlace } from "./PairingScreen.tsx";

export function PhoneButton(): ReactNode {
  const { place, go } = useShell();
  const here = place.route === pairPlace.route;
  return (
    <button
      type="button"
      className={cx("pairing-phone", here && "is-current")}
      aria-current={here ? "page" : undefined}
      onClick={() => go(pairPlace)}
    >
      <Icon name="phone" size={15} />
      <span>Phone</span>
    </button>
  );
}
