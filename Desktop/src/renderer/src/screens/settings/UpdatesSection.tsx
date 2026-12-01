/** Updates: this build's version, Check for Updates, and the stable or beta channel. */
import { type ReactNode, useEffect, useRef, useState } from "react";

import type { UpdateChannel, UpdateCheck, UpdateStatus } from "../../../../contract/service.ts";
import { Button, Segmented } from "../../../../ui/components/index.ts";
import { useShell } from "../../../../ui/shell/index.ts";
import { messageOf, SettingRow, SettingsGroup, useHeldFocus } from "./SettingsScreen.tsx";

type Outcome = { readonly found: UpdateCheck } | { readonly failed: string };

const channels = [
  { value: "stable", label: "Stable" },
  { value: "beta", label: "Beta" },
] as const;

// The app menu's Check for Updates… opens Settings and asks this section to check, as its button does.
let checkAsked = false;
const askListeners = new Set<() => void>();

/** Asks for a check. Returns a function that withdraws the ask if no Updates section has taken it yet. */
export function requestUpdateCheck(): () => void {
  checkAsked = true;
  for (const listener of askListeners) listener();
  return () => {
    checkAsked = false;
  };
}

export function UpdatesSection(): ReactNode {
  const { service } = useShell();
  const [status, setStatus] = useState<UpdateStatus>();
  const [channel, setChannel] = useState<UpdateChannel>();
  const [checking, setChecking] = useState(false);
  const [outcome, setOutcome] = useState<Outcome>();
  const [channelProblem, setChannelProblem] = useState<string>();
  // Each check and switch counts; an answer to an earlier one is no longer what the screen shows.
  const latestCheck = useRef(0);
  const latestSwitch = useRef(0);
  const checkButton = useRef<HTMLButtonElement>(null);
  useHeldFocus(checking, checkButton);
  useEffect(
    () => () => {
      latestCheck.current += 1;
      latestSwitch.current += 1;
    },
    [],
  );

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
    const mine = ++latestCheck.current;
    setChecking(true);
    setOutcome(undefined);
    // The answer and the button's return land together, so the button is ready once the answer shows.
    const settle = (next: Outcome) => {
      if (mine !== latestCheck.current) return;
      setOutcome(next);
      setChecking(false);
    };
    service.checkForUpdates().then(
      (found) => settle({ found }),
      (error: unknown) => settle({ failed: messageOf(error) }),
    );
  };

  // A check the app menu asked for runs once this build's status is known.
  const [asks, setAsks] = useState(0);
  useEffect(() => {
    const hear = () => setAsks((count) => count + 1);
    askListeners.add(hear);
    return () => {
      askListeners.delete(hear);
    };
  }, []);
  useEffect(() => {
    if (!status || !checkAsked) return;
    checkAsked = false;
    checkButton.current?.scrollIntoView({ block: "center" });
    if (status.canCheck) check();
    // `check` is fresh each render; only a new ask or the status starts one.
  }, [status, asks]);

  const switchTo = (next: UpdateChannel) => {
    if (next === channel) return;
    const mine = ++latestSwitch.current;
    // What a check found, or is still finding, was for the other channel.
    latestCheck.current += 1;
    setChecking(false);
    setOutcome(undefined);
    setChannel(next);
    setChannelProblem(undefined);
    service.setUpdateChannel(next).catch((error: unknown) => {
      // Show the channel the updater actually kept.
      void service.getUpdateChannel().then(
        (kept) => mine === latestSwitch.current && setChannel(kept),
        () => {},
      );
      if (mine === latestSwitch.current) setChannelProblem(messageOf(error));
    });
  };

  const canCheck = status?.canCheck ?? false;
  return (
    <SettingsGroup id="settings-updates" title="Updates">
      <SettingRow
        label="Version"
        actions={
          <Button size="small" variant="soft" busy={checking} disabled={!canCheck} onClick={check} ref={checkButton}>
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
