/** The engine: whether it runs, which t3 it runs, its port and data folder, choosing another t3, restarting, and its log. */
import { type ReactNode, useEffect, useRef, useState } from "react";

import type { Engine } from "../../../../contract/model.ts";
import { unwrap } from "../../../../contract/transport.ts";
import { Button, Dot, Sheet } from "../../../../ui/components/index.ts";
import { useShell } from "../../../../ui/shell/index.ts";
import { showInFolderLabel, showLocalFile } from "../../previews/host.ts";
import { askBeforeLeaving } from "../bot/leave.tsx";
import { type EngineInUse, engineInUse, restartChangesEngine } from "./engine.ts";
import { messageOf, SettingRow, SettingsGroup, useHeldFocus } from "./SettingsScreen.tsx";

/**
 * A Restart underway, kept outside the screen: it saves waiting prose first,
 * which can take a while, so leaving and reopening Settings meanwhile neither
 * starts a second one nor hides this one. Once the person has chosen Restart,
 * it goes on even if Settings closes.
 */
let restarting: Promise<void> | undefined;

/** Saves waiting personality and memory before the engine stops; if they can't, the person decides (W41). */
function restartAfterSaving(restart: () => Promise<void>, botName: () => string): Promise<void> {
  restarting ??= (async () => {
    if (await askBeforeLeaving("restart", botName)) await restart();
  })().finally(() => (restarting = undefined));
  return restarting;
}

const stateWords: Record<Engine["state"], string> = {
  running: "Running",
  starting: "Starting…",
  stopped: "Stopped",
  failed: "Couldn’t start",
};

export function EngineSection(): ReactNode {
  const { service, snapshot, botName } = useShell();
  const engine = snapshot.engine;
  const log = useEngineLog();
  const inUse = engineInUse(log);
  // Reopened while a Restart is still underway: busy until it ends, and says if it fails.
  // Read once, so the busy state and the wait below follow the same Restart.
  const [underway] = useState(() => restarting);
  const [starting, setStarting] = useState(underway !== undefined);
  const [choosing, setChoosing] = useState(false);
  const [problem, setProblem] = useState<{ readonly where: "status" | "custom"; readonly message: string }>();
  // The folder's own outcome, so showing it neither clears nor hides the engine's problems.
  const [folderProblem, setFolderProblem] = useState<string>();
  const [showingFolder, setShowingFolder] = useState(false);
  const folderButton = useRef<HTMLButtonElement>(null);
  useHeldFocus(showingFolder, folderButton);
  const [showingLog, setShowingLog] = useState(false);
  useEffect(() => {
    if (!underway) return;
    let shown = true;
    void underway
      .catch((error: unknown) => shown && setProblem({ where: "status", message: messageOf(error) }))
      .finally(() => shown && setStarting(false));
    return () => {
      shown = false;
    };
  }, [underway]);
  const chooseButton = useRef<HTMLButtonElement>(null);
  const restartButton = useRef<HTMLButtonElement>(null);
  const restartBusy = starting || engine.state === "starting";
  useHeldFocus(restartBusy, restartButton);
  useHeldFocus(choosing, chooseButton);
  const resetButton = useRef<HTMLButtonElement>(null);
  useHeldFocus(choosing, resetButton, chooseButton);
  // Reset hides itself once the engine hears of it, so the keyboard goes on from Choose….
  const [resetting, setResetting] = useState(false);
  useEffect(() => {
    if (!resetting || choosing || engine.executableOverride) return;
    setResetting(false);
    const active = document.activeElement;
    if (!active || active === document.body) chooseButton.current?.focus();
  }, [resetting, choosing, engine.executableOverride]);

  const down = engine.state === "stopped" || engine.state === "failed";
  const changes = restartChangesEngine(engine, inUse);

  const startOrRestart = () => {
    setStarting(true);
    setProblem(undefined);
    void (down ? service.startEngine() : restartAfterSaving(() => service.restartEngine(), () => botName))
      .catch((error: unknown) => setProblem({ where: "status", message: messageOf(error) }))
      .finally(() => setStarting(false));
  };

  /** Saves a t3 path, or one the person picks in the file chooser; "" resets to automatic. Holds the buttons until done. */
  const choose = (path: string | (() => Promise<string | null>)) => {
    setChoosing(true);
    setProblem(undefined);
    void (async () => {
      const chosen = typeof path === "string" ? path : await path();
      if (chosen !== null) await service.setEngineExecutable(chosen);
    })()
      .catch((error: unknown) => {
        setResetting(false);
        setProblem({ where: "custom", message: messageOf(error) });
      })
      .finally(() => setChoosing(false));
  };

  const pick = () => choose(async () => unwrap(await window.botto.chooseExecutable()));

  // The main process finds the folder from the engine itself; the renderer only names it.
  const showFolder = () => {
    setShowingFolder(true);
    setFolderProblem(undefined);
    showLocalFile({ kind: "engineData" })
      .catch((error: unknown) => setFolderProblem(messageOf(error)))
      .finally(() => setShowingFolder(false));
  };

  return (
    <SettingsGroup id="settings-engine" title="Engine">
      <SettingRow
        label="Status"
        actions={
          <Button
            size="small"
            variant={changes || engine.state === "failed" ? "primary" : "soft"}
            busy={restartBusy}
            onClick={startOrRestart}
            ref={restartButton}
          >
            {down ? "Start" : "Restart"}
          </Button>
        }
        footer={problem?.where === "status" && <Problem message={problem.message} />}
      >
        <span className="settings__status">
          <Dot tone={engine.state === "running" ? "running" : "quiet"} />
          <b>{stateWords[engine.state]}</b>
        </span>
        {engine.state === "failed" && engine.reason && <p className="settings__detail">{engine.reason}</p>}
      </SettingRow>
      <SettingRow label="Engine in use">
        <InUse inUse={inUse} engine={engine} />
      </SettingRow>
      {engine.port !== undefined && (
        <SettingRow label="Port">
          <span className="settings__number">{engine.port}</span>
        </SettingRow>
      )}
      {engine.dataFolder !== undefined && (
        <SettingRow
          label="Data folder"
          actions={
            <Button size="small" variant="soft" busy={showingFolder} onClick={showFolder} ref={folderButton} aria-label={`${showInFolderLabel}: the engine’s data folder`}>
              {showInFolderLabel}
            </Button>
          }
          footer={folderProblem && <Problem message={`The data folder didn’t ${showInFolderLabel.replace(/^Show/u, "show")}. ${folderProblem}`} />}
        >
          <code className="settings__path settings__path--selectable">{engine.dataFolder}</code>
          <p className="settings__detail">Where the engine keeps your Spaces and its settings.</p>
        </SettingRow>
      )}
      <SettingRow
        label="Custom t3"
        actions={
          <>
            {engine.executableOverride && (
              <Button
                size="small"
                variant="ghost"
                disabled={choosing}
                ref={resetButton}
                onClick={() => {
                  setResetting(true);
                  choose("");
                }}
              >
                Reset
              </Button>
            )}
            <Button size="small" variant="soft" busy={choosing} onClick={pick} ref={chooseButton}>
              Choose…
            </Button>
          </>
        }
        footer={
          problem?.where === "custom" ? (
            <Problem message={problem.message} />
          ) : (
            changes && <p className="settings__note">Restart the engine to use it.</p>
          )
        }
      >
        {engine.executableOverride ? (
          <code className="settings__path">{engine.executableOverride}</code>
        ) : (
          <p className="settings__detail">None. Botto runs the engine it comes with, or t3 from your PATH.</p>
        )}
      </SettingRow>
      <SettingRow
        label="Engine log"
        actions={
          <Button size="small" variant="soft" aria-haspopup="dialog" onClick={() => setShowingLog(true)}>
            Show Log
          </Button>
        }
      >
        <p className="settings__detail">What the engine printed lately, for when something goes wrong.</p>
      </SettingRow>
      <LogSheet open={showingLog} onClose={() => setShowingLog(false)} lines={log} />
    </SettingsGroup>
  );
}

function InUse(props: { readonly inUse: EngineInUse | undefined; readonly engine: Engine }): ReactNode {
  const { inUse, engine } = props;
  if (!inUse) {
    return (
      <p className="settings__detail">
        {engine.state === "failed" ? "None. Botto couldn’t find one to run." : "Botto names it once the engine starts."}
      </p>
    );
  }
  switch (inUse.kind) {
    case "bundled":
      return (
        <span>
          <b>The one Botto comes with</b>
          {inUse.version && <span className="settings__detail"> · T3 Code {inUse.version}</span>}
        </span>
      );
    case "override":
      return (
        <>
          <b>Your custom t3</b>
          <code className="settings__path">{inUse.path}</code>
        </>
      );
    case "path":
      return (
        <>
          <b>t3 from your PATH</b>
          <code className="settings__path">{inUse.path}</code>
        </>
      );
  }
}

function Problem(props: { readonly message: string }): ReactNode {
  return (
    <p className="settings__problem" role="alert">
      {props.message}
    </p>
  );
}

/** The server log, kept current while Settings shows. */
function useEngineLog(): readonly string[] {
  const { service } = useShell();
  const [lines, setLines] = useState<readonly string[]>([]);
  useEffect(() => {
    let live = false;
    const stop = service.subscribe((event) => {
      if (event.type !== "engineLog") return;
      live = true;
      setLines(event.lines);
    });
    service.engineLog().then(
      (read) => {
        if (!live) setLines(read);
      },
      () => {},
    );
    return stop;
  }, [service]);
  return lines;
}

function LogSheet(props: { readonly open: boolean; readonly onClose: () => void; readonly lines: readonly string[] }): ReactNode {
  const { open, onClose, lines } = props;
  // Said inside the sheet: a toast would sit behind the modal, out of reach of VoiceOver.
  const [copied, setCopied] = useState<string>();
  useEffect(() => {
    if (!open) setCopied(undefined);
  }, [open]);
  return (
    <Sheet
      open={open}
      onClose={onClose}
      width="wide"
      title="Engine log"
      subtitle="Recent output from the engine. Pairing codes are left out."
      actions={
        <>
          <span className="settings__copied" role="status">
            {copied}
          </span>
          <Button
            disabled={lines.length === 0}
            onClick={() => {
              void navigator.clipboard.writeText(lines.join("\n")).then(
                () => setCopied("Log copied"),
                () => setCopied("Couldn’t copy the log"),
              );
            }}
          >
            Copy Log
          </Button>
          <Button variant="primary" onClick={onClose}>
            Done
          </Button>
        </>
      }
    >
      <pre className="b-log settings__log" aria-label="Engine log" tabIndex={0}>
        {lines.length > 0 ? lines.join("\n") : "Nothing yet. The engine hasn’t printed anything since it started."}
      </pre>
    </Sheet>
  );
}
