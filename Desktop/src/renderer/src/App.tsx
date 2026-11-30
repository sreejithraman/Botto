import type { ReactNode } from "react";

import { AppShell, hashHistory } from "../../ui/shell/index.ts";
import { RichReplyContent } from "./replies/index.ts";
import { routes } from "./routes.tsx";
import { PhoneButton } from "./screens/pairing/PhoneButton.tsx";
import { useFirstRun } from "./screens/first-run/index.ts";
import { service, useServiceSnapshot } from "./service.ts";
import { ReplyContentProvider } from "./slots/ReplyContent.tsx";

const history = hashHistory();

const desktop = {
  openExternal: (url: string) => void window.botto.openExternal(url),
  openTerminal: () => void window.botto.openTerminal(),
};

/** Botto's window: the design system's shell, first run, the registered screens, and the service. */
export function App(): ReactNode {
  const state = useServiceSnapshot();
  // Launch routing: a bot nobody has set up gets first run, and the shell lands on Home when it ends.
  const firstRun = useFirstRun({ service, state, host: desktop });
  return (
    <ReplyContentProvider renderer={RichReplyContent}>
      <AppShell
        routes={routes}
        service={service}
        state={state}
        history={history}
        toolbarEnd={<PhoneButton />}
        os={window.botto.os}
        setup={firstRun}
        reload={() => window.location.reload()}
      />
    </ReplyContentProvider>
  );
}
