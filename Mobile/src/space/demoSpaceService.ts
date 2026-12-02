import type { BottoService, Space } from "@botto/core/contract";
import { FakeBottoService } from "@botto/core/fake";
import { useEffect, useState } from "react";

// The scaffold's demo routes share a service until the root shell provides one.
export const demoWorkspaceScope = "demo:pip";
let demoService: BottoService | undefined;
export const getDemoSpaceService = () => demoService ??= new FakeBottoService();

export function useDemoSpaces() {
  const [directory, setDirectory] = useState<readonly Space[]>();
  const [failed, setFailed] = useState(false);
  const service = getDemoSpaceService();

  useEffect(() => {
    let active = true;
    let receivedSpaces = false;
    const unsubscribe = service.subscribe((event) => {
      if (event.type !== "spaces") return;
      receivedSpaces = true;
      setDirectory(event.spaces);
      setFailed(false);
    });
    void service.snapshot().then(
      (snapshot) => { if (active && !receivedSpaces) setDirectory(snapshot.spaces); },
      () => { if (active && !receivedSpaces) setFailed(true); },
    );
    return () => { active = false; unsubscribe(); };
  }, [service]);

  return { directory, failed, service };
}
