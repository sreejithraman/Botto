import { CryptoDigestAlgorithm, digestStringAsync } from "expo-crypto";
import { Directory, File, Paths } from "expo-file-system";
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode, type Ref } from "react";
import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { WebView } from "react-native-webview";
import { StillBridge } from "./materialBridge";
import { materialKey, materialRetryMs, MaterialStills, type MaterialRequest } from "./materialCache";
import {
  isMaterialPng, materialBootstrap, materialCommand, materialPageUrl, materialSource, parseMaterialMessage,
  type MaterialMessage,
} from "./materialPage";

const directory = () => new Directory(Paths.cache, "AvatarStills");
async function cacheFile(key: string) {
  const hash = await digestStringAsync(CryptoDigestAlgorithm.SHA256, `oba-0.5.2:${key}`);
  return new File(directory(), `${hash}.png`);
}

const renderers = new Set<StillBridge>();
const subscriptions = new Set<() => void>();

function rendererChanged() {
  for (const notify of subscriptions) notify();
}

function firstRenderer() {
  return renderers.values().next().value;
}

function subscribe(listener: () => void) {
  subscriptions.add(listener);
  return () => subscriptions.delete(listener);
}

const stills = new MaterialStills({
  async read(key) {
    const file = await cacheFile(key);
    if (!file.exists) return null;
    const png = await file.base64();
    if (isMaterialPng(png)) return png;
    file.delete();
    return null;
  },
  async write(key, png) {
    directory().create({ idempotent: true, intermediates: true });
    const file = await cacheFile(key);
    const temporary = new File(directory(), `${file.name}.tmp`);
    try {
      await temporary.write(png, { encoding: "base64" });
      await temporary.move(file, { overwrite: true });
    } finally {
      if (temporary.exists && temporary.uri !== file.uri) temporary.delete();
    }
  },
}, (request) => firstRenderer()?.draw(request) ?? Promise.resolve(null));

/** Elect one of the mounted material faces to host the shared hidden renderer. */
export function useMaterialStill(request: MaterialRequest | undefined, enabled: boolean) {
  const [bridge] = useState(() => new StillBridge());
  const host = useSyncExternalStore(subscribe, firstRenderer) === bridge;
  const hasDemand = useSyncExternalStore(bridge.subscribe, bridge.hasDemand);
  const key = request && materialKey(request);
  const [result, setResult] = useState<{ key: string; png: string }>();
  const cached = key ? stills.peek(key) : undefined;

  useLayoutEffect(() => {
    if (!enabled) return;
    renderers.add(bridge);
    rendererChanged();
    return () => {
      renderers.delete(bridge);
      bridge.close();
      rendererChanged();
    };
  }, [bridge, enabled]);

  useEffect(() => {
    if (!enabled || !request || !key || cached) return;
    const abort = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const load = async () => {
      const png = await stills.load(request, abort.signal);
      if (abort.signal.aborted) return;
      if (png) setResult({ key, png });
      else timer = setTimeout(load, materialRetryMs);
    };
    void load();
    return () => {
      abort.abort();
      clearTimeout(timer);
    };
  }, [cached, enabled, request, key]);

  return { host: enabled && host && hasDemand ? bridge : undefined, png: cached ?? (result?.key === key ? result?.png : undefined) };
}

const stillScript = materialBootstrap(true);
const liveScript = materialBootstrap(false);

interface MaterialPageProps {
  readonly web: Ref<WebView<object>>;
  readonly still: boolean;
  readonly style?: StyleProp<ViewStyle>;
  readonly onMessage: (message: MaterialMessage) => void;
  readonly onFailure: () => void;
}

function MaterialPage({ web, still, style, onMessage, onFailure }: MaterialPageProps) {
  const loaded = useRef(false);
  return (
    <WebView<object>
      ref={web}
      style={[styles.web, style]}
      containerStyle={style}
      source={materialSource}
      originWhitelist={["*"]}
      onShouldStartLoadWithRequest={(request) => !loaded.current && request.url === materialPageUrl}
      onOpenWindow={() => {}}
      incognito
      cacheEnabled={false}
      allowFileAccessFromFileURLs={false}
      allowUniversalAccessFromFileURLs={false}
      javaScriptCanOpenWindowsAutomatically={false}
      allowsLinkPreview={false}
      scrollEnabled={false}
      bounces={false}
      injectedJavaScriptForMainFrameOnly
      injectedJavaScript={still ? stillScript : liveScript}
      onError={onFailure}
      onContentProcessDidTerminate={onFailure}
      onMessage={({ nativeEvent }) => {
        if (nativeEvent.url !== materialPageUrl) return;
        const message = parseMaterialMessage(nativeEvent.data);
        if (!message) return;
        loaded.current = true;
        onMessage(message);
      }}
    />
  );
}

export function HiddenMaterialRenderer({ bridge }: { bridge: StillBridge }) {
  const web = useRef<WebView<object>>(null);
  const currentGeneration = useRef(0);
  const [generation, setGeneration] = useState(0);
  useLayoutEffect(() => bridge.attach({
    inject: (script) => web.current?.injectJavaScript(script),
    reload: () => setGeneration(++currentGeneration.current),
  }), [bridge]);
  return (
    <View style={styles.hidden} pointerEvents="none" accessibilityElementsHidden>
      <MaterialPage key={generation} web={web} still style={styles.hiddenPage}
        onMessage={(message) => {
          if (generation === currentGeneration.current) bridge.receive(message);
        }}
        onFailure={() => {
          if (generation === currentGeneration.current) bridge.fail();
        }} />
    </View>
  );
}

type LiveInput = Omit<MaterialRequest, "pixels">;

export function LiveMaterialFace({
  input, size, fallback, onFailure,
}: {
  input: LiveInput;
  size: number;
  fallback: ReactNode;
  onFailure: () => void;
}) {
  const web = useRef<WebView<object>>(null);
  const [loaded, setLoaded] = useState(false);
  const [painted, setPainted] = useState(false);

  useEffect(() => {
    if (!loaded) return;
    web.current?.injectJavaScript(materialCommand({ kind: "live", input: { ...input, size } }));
  }, [input, loaded, size]);

  useEffect(() => {
    if (painted) return;
    const timeout = setTimeout(onFailure, 45_000);
    return () => clearTimeout(timeout);
  }, [painted, onFailure]);

  const pad = Math.ceil(size * 0.5);
  const viewport = { left: -pad, top: -pad, width: size + 2 * pad, height: size + 2 * pad };
  return (
    <>
      {!painted && fallback}
      <View style={[styles.liveViewport, viewport, !painted && styles.transparent]} pointerEvents="none" accessibilityElementsHidden>
        <MaterialPage web={web} still={false} style={styles.livePage} onFailure={onFailure} onMessage={(message) => {
          if (message.type === "ready") setLoaded(true);
          if (message.type === "live") setPainted(true);
          if (message.type === "failed") onFailure();
        }} />
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  web: { backgroundColor: "transparent" },
  hidden: { position: "absolute", width: 1, height: 1, opacity: 0 },
  hiddenPage: { width: 1, height: 1 },
  liveViewport: { position: "absolute" },
  livePage: { flex: 1 },
  transparent: { opacity: 0 },
});
