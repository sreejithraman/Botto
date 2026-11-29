import type { ReactNode } from "react";

import { AppShell, hashHistory } from "../../ui/shell/index.ts";
import { routes } from "./routes.tsx";
import { service, useServiceSnapshot } from "./service.ts";

const history = hashHistory();

/** Botto's window: the design system's shell, the registered screens, and the service. */
export function App(): ReactNode {
  const state = useServiceSnapshot();
  return (
    <AppShell
      routes={routes}
      service={service}
      state={state}
      history={history}
      os={window.botto.os}
      reload={() => window.location.reload()}
    />
  );
}
