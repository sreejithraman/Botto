/**
 * First run (W8): a new person goes from first launch to a ready bot. They
 * name it and choose its face, then get a provider working. Only `setUpBot`
 * saves, so leaving before it writes nothing. A bot that already exists goes
 * straight Home.
 *
 * The window owns what the person has picked so far (`useFirstRun` runs in
 * App), so a dropped connection or an engine restart keeps it. The shell
 * shows the step in place of the routed screen, after its loading and engine
 * states, and keeps its connection banner over it.
 */
import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";

import type { Bot, ProviderStatus } from "../../../../contract/model.ts";
import type { BottoService } from "../../../../contract/service.ts";
import { BotSays, Button, Card, TextField } from "../../../../ui/components/index.ts";
import type { ShellState } from "../../../../ui/shell/index.ts";
import { LookPicker, proposeLook, type ProposedLook, setupInput } from "./look.tsx";
import {
  firstRunStep,
  type ProviderCard,
  providerCards,
  providersNeedingSetup,
  providerStatusWords,
  providerStep,
  setupMessage,
} from "./rules.ts";
import "./firstRun.css";

/** What first run needs from the desktop beyond the service. */
export interface FirstRunHost {
  readonly openExternal: (url: string) => void;
  readonly openTerminal: () => void;
}

interface Draft {
  readonly name: string;
  readonly look: ProposedLook;
}

/**
 * The first-run step to show over the window, or undefined for the app. Call
 * it once, in App: it holds the draft and the provider checks for the window.
 */
export function useFirstRun(options: {
  readonly service: BottoService;
  readonly state: ShellState;
  readonly host: FirstRunHost;
  /** First run finished or was put off: show Home. */
  readonly onDone: () => void;
}): ReactNode | undefined {
  const { service, state, host, onDone } = options;
  const { snapshot } = state;
  const { bot, spaces } = snapshot;
  const connected = snapshot.connection.state === "connected";
  const [draft, setDraft] = useState<Draft>(() => ({ name: "", look: proposeLook() }));
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  /** What setup saved: the host's answer, which wins over the draft (another device may have set up first). */
  const [savedBot, setSavedBot] = useState<Bot>();
  const [problem, setProblem] = useState<string>();
  const [providers, setProviders] = useState<readonly ProviderStatus[]>();
  const [checking, setChecking] = useState(false);
  const [checkProblem, setCheckProblem] = useState<string>();
  const [notNow, setNotNow] = useState(false);

  const checkingNow = useRef(false);
  const savingNow = useRef(false);
  const check = useCallback(async (): Promise<readonly ProviderStatus[] | undefined> => {
    if (checkingNow.current) return undefined;
    checkingNow.current = true;
    setChecking(true);
    setCheckProblem(undefined);
    try {
      const found = await service.checkProviders();
      setProviders(found);
      return found;
    } catch (error) {
      setCheckProblem(error instanceof Error ? error.message : String(error));
      return undefined;
    } finally {
      checkingNow.current = false;
      setChecking(false);
    }
  }, [service]);

  const step = state.loaded && !state.error ? firstRunStep({ bot, spaces, saving, saved, providers, notNow }) : undefined;

  // Coming back from Terminal or a download page is when a provider has usually just been set up.
  useEffect(() => {
    if (step !== "providers" || !connected) return;
    const again = () => void check();
    window.addEventListener("focus", again);
    return () => window.removeEventListener("focus", again);
  }, [step, connected, check]);

  // Leaving first run, however it ends, lands on Home.
  const shown = useRef(false);
  useEffect(() => {
    if (step) shown.current = true;
    else if (shown.current) {
      shown.current = false;
      onDone();
    }
  }, [step, onDone]);

  if (!step || !bot) return undefined;
  const name = draft.name.trim() || bot.name;

  if (step === "meet") {
    const save = async () => {
      // A ref, not state: two presses before React renders must still save once.
      if (savingNow.current || !connected) return;
      savingNow.current = true;
      setSaving(true);
      setProblem(undefined);
      try {
        setSavedBot(await service.setUpBot(setupInput(name, draft.look)));
      } catch (error) {
        setProblem(setupMessage(error));
        savingNow.current = false;
        setSaving(false);
        return;
      }
      setSaved(true);
      // Straight on to the provider, while the button still shows progress.
      const found = await check();
      if (found === undefined) setProviders((known) => known ?? []);
      savingNow.current = false;
      setSaving(false);
    };
    return (
      <MeetStep
        botName={bot.name}
        name={name}
        draft={draft}
        onDraft={setDraft}
        saving={saving}
        connected={connected}
        problem={problem}
        onSave={() => void save()}
      />
    );
  }

  // Until the bot's own news arrives, show what setup saved.
  const current = bot.needsSetup && savedBot ? savedBot : bot;
  return (
    <ProvidersStep
      botName={current.name}
      look={current.look ?? draft.look}
      cards={providerCards(providersNeedingSetup(providers ?? []))}
      checking={checking}
      connected={connected}
      problem={checkProblem}
      host={host}
      onCheck={() => void check()}
      onNotNow={() => setNotNow(true)}
    />
  );
}

function MeetStep(props: {
  readonly botName: string;
  /** The name setup will save: the typed one, or the one the bot came with. */
  readonly name: string;
  readonly draft: Draft;
  readonly onDraft: (draft: Draft) => void;
  readonly saving: boolean;
  readonly connected: boolean;
  readonly problem: string | undefined;
  readonly onSave: () => void;
}): ReactNode {
  const { botName, name, draft, onDraft, saving, connected, problem, onSave } = props;
  return (
    <div className="first-run first-run--meet">
      <h1 className="first-run__title">Meet your new bot</h1>
      <p className="first-run__lede">Give it a name and a face. You can change both whenever you like.</p>
      <TextField
        className="first-run__name"
        label="Your bot’s name"
        labelHidden
        placeholder={botName}
        value={draft.name}
        autoFocus
        autoComplete="off"
        spellCheck={false}
        readOnly={saving}
        hint="Its Main Space gets this name too."
        onChange={(event) => onDraft({ ...draft, name: event.target.value })}
        onKeyDown={(event) => {
          if (event.key === "Enter" && !event.nativeEvent.isComposing) {
            event.preventDefault();
            onSave();
          }
        }}
      />
      <LookPicker
        className="first-run__look"
        layout="step"
        look={draft.look}
        onChange={(look) => onDraft({ ...draft, look })}
        botName={name}
        busy={saving}
        headingLevel={2}
      />
      {problem && (
        <p className="first-run__problem" role="alert">
          {problem}
        </p>
      )}
      <Button className="first-run__go" variant="primary" size="large" busy={saving} disabled={!connected} onClick={onSave}>
        Say hello to {name}
      </Button>
    </div>
  );
}

function ProvidersStep(props: {
  readonly botName: string;
  readonly look: ProposedLook;
  readonly cards: readonly ProviderCard[];
  readonly checking: boolean;
  readonly connected: boolean;
  readonly problem: string | undefined;
  readonly host: FirstRunHost;
  readonly onCheck: () => void;
  readonly onNotNow: () => void;
}): ReactNode {
  const { botName, look, cards, checking, connected, problem, host, onCheck, onNotNow } = props;
  // A new step: the keyboard starts at its top.
  const page = useRef<HTMLDivElement>(null);
  useEffect(() => page.current?.focus({ preventScroll: true }), []);
  return (
    <div className="first-run first-run--providers" ref={page} tabIndex={-1}>
      <BotSays look={look} activity={checking ? "thinking" : "needsYou"} size="large" title={`${botName} needs a brain`}>
        <p>
          {botName} thinks with Claude or Codex, using your own account. Set up either one and {botName} wakes right up.
        </p>
      </BotSays>
      <ul className="first-run__providers" aria-label="Providers">
        {cards.map((card) => (
          <li key={card.guide.driver}>
            <ProviderCardView card={card} host={host} />
          </li>
        ))}
      </ul>
      <div className="first-run__check">
        <Button variant="primary" size="large" busy={checking} disabled={!connected} onClick={onCheck}>
          Check again
        </Button>
        {problem ? (
          <p className="first-run__problem" role="alert">
            {problem}
          </p>
        ) : (
          <p className="first-run__hint">Signed in already? Check again. Botto also checks whenever you come back to this window.</p>
        )}
        <Button variant="ghost" onClick={onNotNow}>
          Not now
        </Button>
      </div>
    </div>
  );
}

function ProviderCardView(props: { readonly card: ProviderCard; readonly host: FirstRunHost }): ReactNode {
  const { card, host } = props;
  const { guide, state } = card;
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 2_000);
    return () => clearTimeout(timer);
  }, [copied]);
  const copy = () => {
    void navigator.clipboard.writeText(guide.signInCommand).then(
      () => setCopied(true),
      () => setCopied(false),
    );
  };
  return (
    <Card className="first-run__provider" aria-labelledby={`provider-${guide.driver}`}>
      <div className="first-run__provider-head">
        <h2 className="first-run__provider-name" id={`provider-${guide.driver}`}>
          {guide.name}
        </h2>
        <p className={state === "needsSignIn" ? "first-run__state first-run__state--close" : "first-run__state"}>
          {providerStatusWords(state)}
        </p>
      </div>
      <p className="first-run__step">{providerStep(state)}</p>
      {state === "needsSignIn" && (
        <>
          <div className="first-run__command">
            <code>{guide.signInCommand}</code>
            <Button size="small" onClick={copy} aria-label={copied ? "Copied sign-in command" : `Copy ${guide.name}’s sign-in command`}>
              {copied ? "Copied" : "Copy"}
            </Button>
          </div>
          <Button onClick={host.openTerminal}>Open Terminal</Button>
        </>
      )}
      {state === "notInstalled" && (
        <Button onClick={() => host.openExternal(guide.installPage)} aria-description="Opens the install page in your browser">
          Get {guide.name}
        </Button>
      )}
    </Card>
  );
}
