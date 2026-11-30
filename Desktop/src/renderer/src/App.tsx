import type { ReactNode } from "react";

import { AppShell, hashHistory, pathOf } from "../../ui/shell/index.ts";
import { RichReplyContent } from "./replies/index.ts";
import { routes } from "./routes.tsx";
import { PhoneButton } from "./screens/pairing/PhoneButton.tsx";
import { useFirstRun } from "./screens/first-run/index.ts";
import { settingsPlace } from "./screens/settings/SettingsScreen.tsx";
import { service, useServiceSnapshot } from "./service.ts";
import { ReplyContentProvider } from "./slots/ReplyContent.tsx";

const history = hashHistory();

const desktop = {
  openExternal: (url: string) => void window.botto.openExternal(url),
  openTerminal: () => void window.botto.openTerminal(),
};

// The app menu's commands, heard from the first moment, so one that opened the window isn't missed.
window.botto.onMenuCommand((command) => {
  if (command === "settings") history.push(pathOf(routes, settingsPlace));
});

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
