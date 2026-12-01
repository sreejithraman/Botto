/**
 * The top of every Space: its live face, centred and floating over the
 * conversation, with the Space's name in a pill beneath. The conversation (W10)
 * scrolls under it; leave `--layout-space-header` free at its top.
 */
import type { ReactNode } from "react";

import type { BotActivity, BotLook } from "../avatar/index.ts";
import { activityWords, BotFace } from "../components/BotFace.tsx";

export function SpaceHeader(props: { readonly look: BotLook; readonly activity: BotActivity; readonly title: string }): ReactNode {
  const { look, activity, title } = props;
  const words = activityWords(activity);
  return (
    <header className="b-space-header">
      <BotFace look={look} activity={activity} size={56} />
      <div className="b-space-header__pill">
        <h1 className="b-space-header__title">{title}</h1>
        {words && <span className="b-space-header__status">{words}</span>}
      </div>
    </header>
  );
}
