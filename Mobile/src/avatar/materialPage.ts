import bundle from "./materialBundle.generated";
import type { MaterialRequest } from "./materialCache";

export const materialPageUrl = "about:blank";
export const materialSource = {
  baseUrl: materialPageUrl,
  html: `<!doctype html><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'">
<meta name="viewport" content="width=device-width,initial-scale=1"><body></body>`,
};

export function materialBootstrap(still: boolean) {
  return `${bundle}
(() => {
  const post = (type, data = {}) => window.ReactNativeWebView.postMessage(JSON.stringify({type, ...data}));
  let broken = false;
  const fail = () => {
    if (!broken) post("failed");
    broken = true;
  };
  for (const el of [document.documentElement, document.body]) {
    el.style.cssText = "margin:0;background:transparent;overflow:hidden;width:100%;height:100%";
  }
  if (${still}) {
    window.requestAnimationFrame = fn => setTimeout(() => fn(performance.now()), 0);
    window.cancelAnimationFrame = clearTimeout;
    Object.defineProperty(document, "hidden", { value: false });
  }

  // The engine itself can continue with flat paint after WebGL fails. Detect that
  // here so a flat fallback never enters the material cache.
  const getContext = HTMLCanvasElement.prototype.getContext;
  const seen = new WeakSet();
  HTMLCanvasElement.prototype.getContext = function (type, ...args) {
    const context = getContext.call(this, type, ...args);
    if (type === "webgl2") {
      if (!context) fail();
      else if (!seen.has(this)) {
        seen.add(this);
        this.addEventListener("webglcontextlost", fail, { once: true });
      }
    }
    return context;
  };

  let avatar;
  let host;
  window.bottoMaterial = {
    async still({ id, input }) {
      try {
        const png = await BottoAvatarMaterial.render(input);
        if (!broken) post("still", { id, png });
      } catch { fail(); }
    },
    live({ input: { size, ...look } }) {
      try {
        if (!host) {
          host = document.createElement("div");
          host.style.cssText = "position:absolute;left:50%;top:50%;transform:translate(-50%,-50%)";
          document.body.appendChild(host);
        }
        host.style.width = host.style.height = size + "px";
        if (avatar) {
          avatar.update(look);
          return;
        }
        avatar = BottoAvatarMaterial.mount(host, look);
        const painted = () => {
          if (broken) return;
          const canvas = host.querySelector("canvas");
          if (canvas?.style.width) post("live");
          else requestAnimationFrame(painted);
        };
        requestAnimationFrame(painted);
      } catch { fail(); }
    },
  };
  post("ready");
})();
true;`;
}

type MaterialInput = Omit<MaterialRequest, "pixels">;

type Command =
  | { kind: "still"; id: number; input: MaterialInput & { size: number } }
  | { kind: "live"; input: MaterialInput & { size: number } };

export function materialCommand({ kind, ...payload }: Command) {
  // Data is parsed as JSON inside the page. Even valid custom names and path
  // strings can contain quotes and must never enter the script as syntax.
  return `window.bottoMaterial?.${kind}(JSON.parse(${JSON.stringify(JSON.stringify(payload))})); true;`;
}

export type MaterialMessage =
  | { type: "ready" | "live" | "failed" }
  | { type: "still"; id: number; png: string };

export function parseMaterialMessage(data: string): MaterialMessage | undefined {
  try {
    const message = JSON.parse(data);
    if (message?.type === "ready" || message?.type === "live" || message?.type === "failed") return message;
    if (message?.type === "still" && Number.isSafeInteger(message.id) && isMaterialPng(message.png)) return message;
  } catch {
    return undefined;
  }
}

export function isMaterialPng(value: unknown): value is string {
  return typeof value === "string" && value.startsWith("iVBORw0KGgo") && value.length <= 6_000_000
    && /^[A-Za-z0-9+/]+={0,2}$/.test(value);
}
