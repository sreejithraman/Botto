/** About: the version, Botto's links, and the open-source licenses it ships with. */
import { type ReactNode, useEffect, useState } from "react";

import { Button, LinkButton, Sheet } from "../../../../ui/components/index.ts";
import { useShell } from "../../../../ui/shell/index.ts";
import { Markdown } from "../../replies/Markdown.tsx";
import { SettingRow, SettingsGroup } from "./SettingsScreen.tsx";
// The repository's own notices and license texts, built into the app so they read offline.
import notices from "../../../../../../THIRD_PARTY_NOTICES.md?raw";
import bottoLicense from "../../../../../../LICENSE?raw";

const licenseFiles = import.meta.glob<string>("../../../../../../LICENSES/*.txt", {
  query: "?raw",
  import: "default",
  eager: true,
});

/** Each bundled license by its file's name, such as `Allo`, in order. */
const licenses = Object.entries(licenseFiles)
  .map(([path, text]) => ({ name: path.split("/").pop()!.replace(/\.txt$/u, ""), text }))
  .sort((a, b) => a.name.localeCompare(b.name));

const repository = "https://github.com/sreejithraman/Botto";
const links = [
  { label: "Release notes", url: `${repository}/releases` },
  { label: "Source code", url: repository },
  { label: "Report a problem", url: `${repository}/issues` },
] as const;

const open = (url: string) => void window.botto.openExternal(url);

export function AboutSection(): ReactNode {
  const { service } = useShell();
  const [version, setVersion] = useState<string>();
  const [showingLicenses, setShowingLicenses] = useState(false);
  useEffect(() => {
    let current = true;
    service.updateStatus().then(
      (status) => current && setVersion(status.version),
      () => {},
    );
    return () => {
      current = false;
    };
  }, [service]);

  return (
    <SettingsGroup id="settings-about" title="About Botto">
      <SettingRow label="Botto">
        <b>{version ? `Version ${version}` : "Botto"}</b>
        <p className="settings__detail">Your bot, on this computer and your phone. Free and open source under the MIT License.</p>
      </SettingRow>
      <SettingRow label="Links">
        <ul className="settings__links">
          {links.map((link) => (
            <li key={link.url}>
              <LinkButton onClick={() => open(link.url)}>{link.label}</LinkButton>
            </li>
          ))}
        </ul>
      </SettingRow>
      <SettingRow
        label="Licenses"
        actions={
          <Button size="small" variant="soft" aria-haspopup="dialog" onClick={() => setShowingLicenses(true)}>
            Show Licenses
          </Button>
        }
      >
        <p className="settings__detail">The open-source work Botto is built on, and the terms it comes under.</p>
      </SettingRow>
      <LicensesSheet open={showingLicenses} onClose={() => setShowingLicenses(false)} />
    </SettingsGroup>
  );
}

function LicensesSheet(props: { readonly open: boolean; readonly onClose: () => void }): ReactNode {
  return (
    <Sheet
      open={props.open}
      onClose={props.onClose}
      width="wide"
      title="Open-source licenses"
      subtitle="Botto, and the work it builds on."
      actions={
        <Button variant="primary" onClick={props.onClose}>
          Done
        </Button>
      }
    >
      <div className="settings__licenses">
        <Markdown source={notices} openLink={open} copyCode={false} className="settings__notices" />
        {[{ name: "Botto", text: bottoLicense }, ...licenses].map((license) => (
          <details key={license.name} className="settings__license">
            <summary>{license.name}</summary>
            <pre>{license.text.trim()}</pre>
          </details>
        ))}
      </div>
    </Sheet>
  );
}
