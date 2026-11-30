/** Updates: this build's version, Check for Updates, and the stable or beta channel. */
import { type ReactNode, useEffect, useState } from "react";

import type { UpdateChannel, UpdateCheck, UpdateStatus } from "../../../../contract/service.ts";
import { Button, Segmented } from "../../../../ui/components/index.ts";
import { useShell } from "../../../../ui/shell/index.ts";
import { messageOf, SettingRow, SettingsGroup } from "./SettingsScreen.tsx";

type Outcome = { readonly found: UpdateCheck } | { readonly failed: string };

const channels = [
  { value: "stable", label: "Stable" },
  { value: "beta", label: "Beta" },
] as const;

export function UpdatesSection(): ReactNode {
  const { service } = useShell();
  const [status, setStatus] = useState<UpdateStatus>();
  const [channel, setChannel] = useState<UpdateChannel>();
  const [checking, setChecking] = useState(false);
  const [outcome, setOutcome] = useState<Outcome>();
  const [channelProblem, setChannelProblem] = useState<string>();

  useEffect(() => {
    let current = true;
    service.updateStatus().then(
      (read) => current && setStatus(read),
      () => current && setStatus({ version: "", canCheck: false }),
    );
    service.getUpdateChannel().then(
      (read) => current && setChannel(read),
      () => current && setChannel("stable"),
    );
    return () => {
      current = false;
    };
  }, [service]);

  const check = () => {
    setChecking(true);
    setOutcome(undefined);
    service
      .checkForUpdates()
      .then(
        (found) => setOutcome({ found }),
        (error: unknown) => setOutcome({ failed: messageOf(error) }),
      )
      .finally(() => setChecking(false));
  };

  const switchTo = (next: UpdateChannel) => {
    if (next === channel) return;
    const before = channel;
    setChannel(next);
    setChannelProblem(undefined);
    // What a check found was for the other channel.
    setOutcome(undefined);
    service.setUpdateChannel(next).catch((error: unknown) => {
      setChannel(before);
      setChannelProblem(messageOf(error));
    });
  };

  const canCheck = status?.canCheck ?? false;
  return (
    <SettingsGroup id="settings-updates" title="Updates">
      <SettingRow
        label="Version"
        actions={
          <Button size="small" variant="soft" busy={checking} disabled={!canCheck} onClick={check}>
            Check for Updates
          </Button>
        }
        footer={
          status && !canCheck ? (
            <p className="settings__note">This copy of Botto can’t update itself. Updates come with the released app.</p>
          ) : (
            <Outcome outcome={outcome} checking={checking} />
          )
        }
      >
        <b>{status ? `Botto ${status.version}`.trim() : "Botto"}</b>
      </SettingRow>
      <SettingRow
        label="Channel"
        footer={
          channelProblem ? (
            <p className="settings__problem" role="alert">
              {channelProblem}
            </p>
          ) : (
            <p className="settings__note">Beta builds arrive earlier and may be less stable. Stable gets each release once it’s ready.</p>
          )
        }
      >
        {channel && <Segmented label="Update channel" options={channels} value={channel} onChange={switchTo} />}
      </SettingRow>
    </SettingsGroup>
  );
}

/** What the last check found, said where the person asked. */
function Outcome(props: { readonly outcome: Outcome | undefined; readonly checking: boolean }): ReactNode {
  const { outcome, checking } = props;
  if (outcome && "failed" in outcome) {
    return (
      <p className="settings__problem" role="alert">
        {outcome.failed}
      </p>
    );
  }
  let words: string | undefined;
  if (checking) words = "Checking for updates…";
  else if (outcome) words = foundWords(outcome.found);
  return (
    <p className="settings__note" role="status">
      {words}
    </p>
  );
}

function foundWords(found: UpdateCheck): string {
  switch (found.state) {
    case "upToDate":
      return "You’re up to date.";
    case "downloading":
      return `${named(found.version)} is downloading. It installs when you quit Botto.`;
    case "ready":
      return `${named(found.version)} is ready. It installs when you quit Botto.`;
  }
}

function named(version: string): string {
  return version ? `Botto ${version}` : "A newer Botto";
}
