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
import { type ReactNode, useEffect, useRef, useState } from "react";

import type { Bot, ProviderStatus } from "../../../../contract/model.ts";
import type { BottoService } from "../../../../contract/service.ts";
import { BotSays, Button, TextField } from "../../../../ui/components/index.ts";
import type { ShellState } from "../../../../ui/shell/index.ts";
import { ProviderGuide } from "../providers/ProviderGuide.tsx";
import { guideIntro } from "../providers/ProviderHelp.tsx";
import type { Providers } from "../providers/useProviders.tsx";
import { LookPicker, proposeLook, type ProposedLook, setupInput } from "./look.tsx";
import { firstRunStep, type ProviderCard, providerCards, providersNeedingSetup, setupMessage } from "./rules.ts";
import "./firstRun.css";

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
  /** The window's provider checks, which first run shares with the help on Home and in a Space. */
  readonly providers: Providers;
}): ReactNode | undefined {
  const { service, state, providers: checks } = options;
  const { snapshot } = state;
  const { bot, spaces } = snapshot;
  const connected = snapshot.connection.state === "connected";
  const [draft, setDraft] = useState<Draft>(() => ({ name: "", look: proposeLook() }));
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  /** What setup saved: the host's answer, which wins over the draft (another device may have set up first). */
  const [savedBot, setSavedBot] = useState<Bot>();
  const [problem, setProblem] = useState<string>();
  /** The check right after setup couldn't look, so first run ends rather than wait on it. */
  const [unchecked, setUnchecked] = useState(false);
  const [notNow, setNotNow] = useState(false);
  const savingNow = useRef(false);
  const { check } = checks;
  const [finished, setFinished] = useState(false);
  // The guide keeps what the last check found while the connection is down, as it keeps the draft.
  const [seen, setSeen] = useState<readonly ProviderStatus[]>();
  if (saved && !finished && checks.providers !== undefined && checks.providers !== seen) setSeen(checks.providers);
  const providers = checks.providers ?? seen ?? (unchecked ? [] : undefined);

  // Coming back from Terminal or a download page re-checks for the whole window (useProviders).
  const shown = state.loaded && !state.error && bot !== undefined;
  const next = shown ? firstRunStep({ bot, spaces, saving, saved, providers, notNow }) : undefined;
  // Once first run hands the window over after setup, it stays over: a later check that finds no
  // provider, after a reconnect say, is Home's and the Space's help to show, not first run's.
  // Only an answer ends it: a dropped connection, a reload or a check still out never do.
  const answered = notNow || unchecked || providers !== undefined;
  if (shown && saved && !saving && answered && next === undefined && !finished) setFinished(true);
  const step = finished ? undefined : next;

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
      if (found === undefined) setUnchecked(true);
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
      checks={checks}
      connected={connected}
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
  readonly checks: Providers;
  readonly connected: boolean;
  readonly onNotNow: () => void;
}): ReactNode {
  const { botName, look, cards, checks, connected, onNotNow } = props;
  // A new step: the keyboard starts at its top.
  const page = useRef<HTMLDivElement>(null);
  useEffect(() => page.current?.focus({ preventScroll: true }), []);
  return (
    <div className="first-run first-run--providers" ref={page} tabIndex={-1}>
      <BotSays look={look} activity={checks.checking ? "thinking" : "needsYou"} size="large" title={`${botName} needs a brain`}>
        <p>{guideIntro(botName)}</p>
      </BotSays>
      <ProviderGuide
        cards={cards}
        checking={checks.checking}
        connected={connected}
        problem={checks.problem}
        host={checks.host}
        onCheck={() => void checks.check()}
        after={
          <Button variant="ghost" onClick={onNotNow}>
            Not now
          </Button>
        }
      />
    </div>
  );
}
