/**
 * The top of every Space: its live face, centred and floating over the
 * conversation, with the Space's name in a pill beneath. Any Space but Main
 * wears its icon as a badge on the face; the badge opens Change icon. The
 * conversation (W10) scrolls under it; leave `--layout-space-header` free at
 * its top.
 */
import type { ReactNode } from "react";

import type { Space } from "../../contract/model.ts";
import type { BotActivity, BotLook } from "../avatar/index.ts";
import { activityWords, BotFace } from "../components/BotFace.tsx";
import { SpaceIconTile } from "../components/SpaceIcon.tsx";

export function SpaceHeader(props: {
  readonly look: BotLook;
  readonly activity: BotActivity;
  readonly title: string;
  /** The Space showing: any but Main shows its icon on the face. */
  readonly space?: Space;
  /** Opens Change icon from the badge. */
  readonly onChangeIcon?: () => void;
}): ReactNode {
  const { look, activity, title, space, onChangeIcon } = props;
  const words = activityWords(activity);
  const badge = space && !space.isMain && <SpaceIconTile spaceId={space.id} title={title} icon={space.icon} size={22} />;
  return (
    <header className="b-space-header">
      <div className="b-space-header__face">
        <BotFace look={look} activity={activity} size={56} />
        {badge &&
          (onChangeIcon ? (
            <button type="button" className="b-space-header__badge" aria-label={`Change icon for ${title}`} title="Change icon" onClick={onChangeIcon}>
              {badge}
            </button>
          ) : (
            <span className="b-space-header__badge">{badge}</span>
          ))}
      </div>
      <div className="b-space-header__pill">
        <h1 className="b-space-header__title">{title}</h1>
        {words && <span className="b-space-header__status">{words}</span>}
      </div>
    </header>
  );
}
