import { createContext, useCallback, useContext, useLayoutEffect, useMemo, useState, type ReactNode } from "react";

interface Covering {
  readonly covered: boolean;
  readonly cover: () => () => void;
}

const CoveringContext = createContext<Covering | undefined>(undefined);

/** Counts the sheets open over one Space, as SwiftUI's child modals stop its attachment imports. */
export function CoveringProvider({ children }: { children: ReactNode }) {
  const [sheets, setSheets] = useState(0);
  const cover = useCallback(() => {
    setSheets((count) => count + 1);
    return () => setSheets((count) => count - 1);
  }, []);
  const covered = sheets > 0;
  const value = useMemo(() => ({ covered, cover }), [covered, cover]);
  return <CoveringContext.Provider value={value}>{children}</CoveringContext.Provider>;
}

/** Marks the Space covered while `open`. */
export function useCovering(open: boolean) {
  const cover = useContext(CoveringContext)?.cover;
  useLayoutEffect(() => (open && cover ? cover() : undefined), [open, cover]);
}

export function useCovered() {
  return useContext(CoveringContext)?.covered === true;
}
