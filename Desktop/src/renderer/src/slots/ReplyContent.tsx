import { createContext, type ReactNode, useContext } from "react";

import type { Message } from "../../../contract/model.ts";

export interface ReplyContentProps {
  readonly message: Message;
  /** The reply is still arriving. */
  readonly isStreaming: boolean;
}

export type ReplyContentRenderer = (props: ReplyContentProps) => ReactNode;

/** Plain text until rich replies register their renderer. */
export const plainReplyContent: ReplyContentRenderer = ({ message }) => (
  <p className="reply-text">{message.text}</p>
);

const ReplyContentContext = createContext<ReplyContentRenderer>(plainReplyContent);

/**
 * The slot every conversation renders message bodies through. A rich-content
 * renderer plugs in here, so the conversation never knows how replies look.
 */
export function ReplyContentProvider(props: {
  readonly renderer: ReplyContentRenderer;
  readonly children: ReactNode;
}): ReactNode {
  return <ReplyContentContext.Provider value={props.renderer}>{props.children}</ReplyContentContext.Provider>;
}

export function ReplyContent(props: ReplyContentProps): ReactNode {
  const Renderer = useContext(ReplyContentContext);
  return <Renderer {...props} />;
}
