/**
 * Every screen the window can show. A screen task adds its folder under
 * `screens/` and one line here; the shell does the rest (docs/design/README.md).
 */
import { checkRoutes, type ScreenRoute } from "../../ui/shell/index.ts";
import { botRoute } from "./screens/bot/BotScreen.tsx";
import { homeRoute } from "./screens/home/HomeScreen.tsx";
import { pairingRoute } from "./screens/pairing/PairingScreen.tsx";
import { settingsRoute } from "./screens/settings/SettingsScreen.tsx";
import { spaceRoute } from "./screens/space/SpaceScreen.tsx";

export const routes: readonly ScreenRoute[] = checkRoutes([
  homeRoute,
  spaceRoute,
  pairingRoute,
  botRoute,
  settingsRoute,
]);
