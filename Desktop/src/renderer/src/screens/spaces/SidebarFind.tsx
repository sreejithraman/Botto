/** The sidebar's search (W9's find-or-start field), wired to the service and the preview window. ⌘K focuses it. */
import type { ReactNode } from "react";

import { BottoServiceError } from "../../../../contract/service.ts";
import { FindOrStart } from "../../../../ui/components/index.ts";
import { spacePlace, useShell } from "../../../../ui/shell/index.ts";

export function SidebarFind(): ReactNode {
  const { service, snapshot, botName, go } = useShell();
  return (
    <FindOrStart
      size="compact"
      spaces={snapshot.spaces}
      botName={botName}
      listFiles={() => service.listOutputs()}
      createSpace={(title) => service.createSpace({ title })}
      openSpace={(spaceId) => go(spacePlace(spaceId))}
      openFile={async (output) => {
        const file = await service.downloadOutput(output.relativePath);
        const opened = await window.botto.openPreview({ title: output.name, file });
        if (!opened.ok) throw new BottoServiceError(opened.error);
      }}
    />
  );
}
