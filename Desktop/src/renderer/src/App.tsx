import { type ReactNode, useEffect } from "react";

import { AppShell, hashHistory, pathOf } from "../../ui/shell/index.ts";
import { RichReplyContent } from "./replies/index.ts";
import { routes } from "./routes.tsx";
import { PhoneButton } from "./screens/pairing/PhoneButton.tsx";
import { useFirstRun } from "./screens/first-run/index.ts";
import { pairPlace, requestPairing } from "./screens/pairing/PairingScreen.tsx";
import { ProvidersProvider, useProviders } from "./screens/providers/useProviders.tsx";
import { settingsPlace } from "./screens/settings/SettingsScreen.tsx";
import { service, useServiceSnapshot } from "./service.ts";
import { ReplyContentProvider } from "./slots/ReplyContent.tsx";

const history = hashHistory();

const desktop = {
  openExternal: (url: string) => void window.botto.openExternal(url),
  openTerminal: () => void window.botto.openTerminal(),
};

const openSettings = () => history.push(pathOf(routes, settingsPlace));

// The app menu's commands, heard from the first moment, so one that opened the window isn't missed.
window.botto.onMenuCommand((command) => {
  if (command === "settings") {
    // The newer command wins over a pairing still waiting.
    pairingWaits = false;
    openSettings();
  } else if (command === "pair-phone") openPairing();
});

// Pairing waits until the window knows the bot and no first run shows: nothing may act for a bot
// that isn't set up, and leaving first run lands on Home. It opens once the window can show it.
let pairingCanShow = false;
let pairingWaits = false;
function openPairing(): void {
  if (!pairingCanShow) pairingWaits = true;
  else if (!requestPairing()) history.push(pathOf(routes, pairPlace));
}

/** Botto's window: the design system's shell, first run, the registered screens, and the service. */
export function App(): ReactNode {
  const state = useServiceSnapshot();
  // What this Mac can think with, for first run and the provider help on Home and in a Space.
  const providers = useProviders(service, state.snapshot.connection.state === "connected", desktop);
  // Launch routing: a bot nobody has set up gets first run, and the shell lands on Home when it ends.
  const firstRun = useFirstRun({ service, state, providers });
  // A loaded snapshot can come before the engine says who the bot is, and first run with it.
  const canShow = state.loaded && state.snapshot.bot !== undefined && !firstRun;
  useEffect(() => {
    pairingCanShow = canShow;
    if (!canShow || !pairingWaits) return;
    pairingWaits = false;
    openPairing();
  }, [canShow]);
  return (
    <ReplyContentProvider renderer={RichReplyContent}>
      <ProvidersProvider value={providers}>
        <AppShell
          routes={routes}
          service={service}
          state={state}
          history={history}
          toolbarEnd={<PhoneButton />}
          os={window.botto.os}
          setup={firstRun}
          openSettings={openSettings}
          reload={() => window.location.reload()}
        />
      </ProvidersProvider>
    </ReplyContentProvider>
  );
}
