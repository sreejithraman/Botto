import type { OutputFile, Space } from "@botto/core/contract";
import { search } from "@botto/core/domain";
import { useEffect, useState } from "react";
import { isOutputPath } from "../bot/Outputs";
import { useShell } from "./Shell";

export function useSpaceSearch(query: string, spaces: readonly Space[]) {
  const { service, workspaceScope } = useShell();
  const [result, setResult] = useState<{
    scope: string;
    service: typeof service;
    files?: readonly OutputFile[];
    error?: string;
  }>();
  const current = result?.scope === workspaceScope && result.service === service ? result : undefined;
  const [attempt, setAttempt] = useState(0);
  const enabled = Boolean(query.trim());

  useEffect(() => {
    setResult(undefined);
    if (!enabled) return;
    let active = true;
    void service.listOutputs().then(
      (outputs) => {
        if (active) setResult({
          scope: workspaceScope,
          service,
          files: outputs.filter(({ relativePath }) => isOutputPath(relativePath)),
        });
      },
      (failure: unknown) => {
        if (active) setResult({
          scope: workspaceScope,
          service,
          error: failure instanceof Error ? failure.message : "Couldn’t search output files.",
        });
      },
    );
    return () => { active = false; };
  }, [attempt, enabled, service, workspaceScope]);

  return {
    matching: enabled ? search(query, spaces, current?.files ?? []) : undefined,
    loadingFiles: enabled && current === undefined,
    error: current?.error,
    retry: () => setAttempt((value) => value + 1),
  };
}
