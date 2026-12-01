import { type ReactNode, useEffect } from "react";

import { AppShell, hashHistory, pathOf, shellCommands } from "../../ui/shell/index.ts";
import { RichReplyContent } from "./replies/index.ts";
import { routes } from "./routes.tsx";
import { useFirstRun } from "./screens/first-run/index.ts";
import { botPlace } from "./screens/bot/BotScreen.tsx";
import { pairPlace, requestPairing } from "./screens/pairing/PairingScreen.tsx";
import { ProvidersProvider, useProviders } from "./screens/providers/useProviders.tsx";
import { settingsPlace } from "./screens/settings/SettingsScreen.tsx";
import { requestUpdateCheck } from "./screens/settings/UpdatesSection.tsx";
import { SidebarFind } from "./screens/spaces/SidebarFind.tsx";
import { service, useServiceSnapshot } from "./service.ts";
import { ReplyContentProvider } from "./slots/ReplyContent.tsx";

const history = hashHistory();

const desktop = {
  openExternal: (url: string) => void window.botto.openExternal(url),
  openTerminal: () => void window.botto.openTerminal(),
};

const openSettings = () => history.push(pathOf(routes, settingsPlace));
const commands = shellCommands();

// The app menu's commands, heard from the first moment, so one that opened the window isn't missed.
window.botto.onMenuCommand((command) => {
  // A modal sheet keeps the place behind it still, as the shell's own shortcuts do, so its draft isn't lost.
  // Pairing, which the menu bar item offers too, waits for the sheet to close instead.
  if (modalShows()) {
    if (command !== "pair-phone") return;
    commands.send("asked");
    openPairing();
    return;
  }
  // The newer command wins over a pairing still waiting, and over a Space still being made, even when pairing waits too.
  if (command !== "pair-phone") pairingWaits = false;
  if (command !== "new-space") commands.send("asked");
  switch (command) {
    case "settings":
      openSettings();
      break;
    case "pair-phone":
      openPairing();
      break;
    case "bot-page":
      history.push(pathOf(routes, botPlace));
      break;
    case "new-space":
      commands.send("new-space");
      break;
    case "check-for-updates": {
      // Settings' own check: it only asks the updater, and never publishes anything.
      const withdraw = requestUpdateCheck();
      openSettings();
      // The ask is for this visit to Settings. If the window moves on first (first run ending on Home, say),
      // a check nobody is waiting for doesn't start on some later visit.
      const settingsPath = pathOf(routes, settingsPlace);
      const stop = history.subscribe(() => {
        if (history.path() === settingsPath) return;
        withdraw();
        stop();
      });
      break;
    }
  }
});

// Pairing waits until the window knows the bot and no first run shows: nothing may act for a bot
// that isn't set up, and leaving first run lands on Home. It opens once the window can show it.
let pairingCanShow = false;
let pairingWaits = false;
function openPairing(): void {
  if (!pairingCanShow) pairingWaits = true;
  else if (modalShows()) {
    pairingWaits = true;
    afterModal();
  } else {
    // Pairing is the latest ask, even when a fresh code comes where pairing shows.
    commands.send("asked");
    if (!requestPairing()) history.push(pathOf(routes, pairPlace));
  }
}
function modalShows(): boolean {
  return document.querySelector("dialog[open]:modal") !== null;
}
// Watches, only while pairing waits on one, for the modal sheet to close or go.
let modalWatch: MutationObserver | undefined;
function afterModal(): void {
  if (modalWatch) return;
  modalWatch = new MutationObserver(() => {
    if (modalShows()) return;
    modalWatch?.disconnect();
    modalWatch = undefined;
    if (!pairingWaits || !pairingCanShow) return;
    pairingWaits = false;
    openPairing();
  });
  modalWatch.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["open"] });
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
          sidebarSearch={<SidebarFind />}
          os={window.botto.os}
          setup={firstRun}
          openSettings={openSettings}
          openPairing={openPairing}
          commands={commands}
          reload={() => window.location.reload()}
        />
      </ProvidersProvider>
    </ReplyContentProvider>
  );
}
