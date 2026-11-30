import type { ReactNode } from "react";

import { AppShell, hashHistory } from "../../ui/shell/index.ts";
import { RichReplyContent } from "./replies/index.ts";
import { routes } from "./routes.tsx";
import { PhoneButton } from "./screens/pairing/PhoneButton.tsx";
import { service, useServiceSnapshot } from "./service.ts";
import { ReplyContentProvider } from "./slots/ReplyContent.tsx";

const history = hashHistory();

/** Botto's window: the design system's shell, the registered screens, and the service. */
export function App(): ReactNode {
  const state = useServiceSnapshot();
  return (
    <ReplyContentProvider renderer={RichReplyContent}>
      <AppShell
        routes={routes}
        service={service}
        state={state}
        history={history}
        toolbarEnd={<PhoneButton />}
        os={window.botto.os}
        reload={() => window.location.reload()}
      />
    </ReplyContentProvider>
  );
}
