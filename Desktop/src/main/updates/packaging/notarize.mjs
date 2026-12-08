import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// electron-builder runs this after signing the app and before creating the
// release ZIP, its blockmap and update metadata. All three cover the stapled app.
export default async function notarize({ appOutDir }) {
  const app = join(appOutDir, "Botto.app");
  const run = (command, args) => execFileSync(command, args, { stdio: "inherit" });
  const requirement = [
    'identifier "com.sree.botto.mac"',
    "anchor apple generic",
    "certificate leaf[subject.OU] = K6239Y94G5",
    "certificate leaf[field.1.2.840.113635.100.6.1.13] exists",
  ].join(" and ");
  run("codesign", ["--verify", "--deep", "--strict", app]);
  run("codesign", ["--verify", `-R=${requirement}`, app]);
  run("codesign", ["--verify", "--strict", join(app, "Contents/Resources/T3Engine/t3")]);

  const temp = mkdtempSync(join(tmpdir(), "botto-desktop-notary-"));
  try {
    const archive = join(temp, "Botto.zip");
    run("ditto", ["-c", "-k", "--keepParent", app, archive]);
    const profile = process.env.BOTTO_NOTARY_PROFILE;
    if (profile) {
      const args = ["notarytool", "submit", archive, "--wait", "--keychain-profile", profile];
      if (process.env.BOTTO_NOTARY_KEYCHAIN) args.push("--keychain", process.env.BOTTO_NOTARY_KEYCHAIN);
      run("xcrun", args);
    } else {
      run("asc", ["notarization", "submit", "--file", archive, "--wait"]);
    }
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
  run("xcrun", ["stapler", "staple", app]);
  run("xcrun", ["stapler", "validate", app]);
  run("spctl", ["--assess", "--type", "execute", "-vv", app]);
}
