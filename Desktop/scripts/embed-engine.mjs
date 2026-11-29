// electron-builder afterPack hook: embeds the pinned T3 engine in the packed
// app's Resources, before signing, with the same script and T3Engine/ layout
// BottoMac's build uses. (extraResources would filter out its node_modules.)
import { execFileSync } from "node:child_process";
import { join, resolve } from "node:path";

export default async function embedEngine(context) {
  if (context.electronPlatformName !== "darwin") return;
  const app = join(context.appOutDir, `${context.packager.appInfo.productFilename}.app`);
  const script = resolve(import.meta.dirname, "../../scripts/bundle-t3-engine.sh");
  execFileSync(script, ["--embed", join(app, "Contents", "Resources")], { stdio: "inherit" });
}
