import { useEffect, useState } from "react";

let nextID = 0;
type PairingIntent = { id: number; link: string };
let pending: PairingIntent | undefined;
let receive: ((intent: PairingIntent) => void) | undefined;

// Keep the one-time code out of the router's URL and navigation state.
export function receivePairingIntent(path: string): string {
  if (!/^t3code:\/\/pair(?=[/:?#]|$)/iu.test(path)) return path;
  const intent = { id: ++nextID, link: path };
  if (receive) receive(intent);
  else pending = intent;
  return "/pair";
}

export function usePairingIntent() {
  const [intent, setIntent] = useState<PairingIntent>();
  useEffect(() => {
    receive = setIntent;
    if (pending) {
      setIntent(pending);
      pending = undefined;
    }
    return () => {
      if (receive === setIntent) receive = undefined;
    };
  }, []);
  return intent;
}
