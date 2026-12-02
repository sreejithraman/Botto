import { useNavigation, useRouter } from "expo-router";
import { useLayoutEffect, useRef, useState } from "react";
import { haptics } from "../src/haptics";
import { useConnection } from "../src/pairing/ConnectionProvider";
import { usePairingIntent } from "../src/pairing/intent";
import { PairingSheet } from "../src/pairing/PairingSheet";

export default function PairRoute() {
  const router = useRouter();
  const navigation = useNavigation();
  const [connecting, setConnecting] = useState(false);
  const connection = useConnection();
  const intent = usePairingIntent();
  const currentIntent = useRef(intent);
  useLayoutEffect(() => { currentIntent.current = intent; }, [intent]);
  useLayoutEffect(() => {
    navigation.setOptions({ gestureEnabled: !connecting });
  }, [connecting, navigation]);

  return (
    <PairingSheet key={intent?.id} initialLink={intent?.link}
      savedAddress={connection.saved?.serverURL}
      olderSetup={Boolean(connection.saved && !connection.saved.t3)}
      unavailable={connection.loading || Boolean(connection.problem && !connection.saved)}
      exchange={connection.runtime.exchange} onConnectingChange={setConnecting}
      onConnect={async (candidate, signal) => {
        await connection.pair(candidate, signal);
        if (!navigation.isFocused() || currentIntent.current !== intent) return;
        if (!signal.aborted) haptics.play("celebration");
        router.dismissTo("/");
      }} />
  );
}
