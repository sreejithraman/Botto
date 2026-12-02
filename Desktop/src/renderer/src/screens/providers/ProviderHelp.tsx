/**
 * Provider help outside first run (BottoMac's `MacProviderBanner` and
 * `MacProviderGuide`, W34): while the bot is set up but nothing on this Mac
 * can answer, Home and a Space say so with Show me how, and an empty Space
 * holds the whole guide. All of it goes once one provider works.
 */
import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";

import { BotSays, Button, Sheet, useToast } from "../../../../ui/components/index.ts";
import { useShell } from "../../../../ui/shell/index.ts";
import { providerCards, providersNeedingSetup, providerSummary, showsProviderHelp } from "@botto/core/presentation";
import { ProviderGuide } from "./ProviderGuide.tsx";
import { useWindowProviders } from "./useProviders.tsx";

export interface ProviderHelp {
  /** Nothing on this Mac can answer for the set-up bot. */
  readonly shows: boolean;
  /**
   * This connection's check found a provider that works: help that goes now goes
   * because of that, not because the connection dropped.
   */
  readonly solved: boolean;
  /** One of the providers Botto explains only needs a sign-in. */
  readonly signInNeeded: boolean;
}

export function useProviderHelp(): ProviderHelp {
  const { snapshot } = useShell();
  const { providers } = useWindowProviders();
  const shows = showsProviderHelp({
    bot: snapshot.bot,
    spaces: snapshot.spaces,
    connected: snapshot.connection.state === "connected",
    providers,
  });
  const signInNeeded = shows && providerCards(providersNeedingSetup(providers ?? [])).some((card) => card.state === "needsSignIn");
  const solved = providers?.some((provider) => provider.state === "ready") === true;
  return { shows, solved, signInNeeded };
}

/**
 * The one line on Home and over a conversation, with the guide a press away.
 * A place that holds its own sheet passes `onShowGuide`, so the sheet outlives this line.
 */
export function ProviderBanner(props: { readonly className?: string; readonly onShowGuide?: () => void }): ReactNode {
  const { look, botName } = useShell();
  const { providers } = useWindowProviders();
  const help = useProviderHelp();
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  const show = props.onShowGuide ?? (() => setOpen(true));
  if (!help.shows && !open) return null;
  return (
    <div className={props.className}>
      {help.shows && (
        <BotSays
          look={look}
          activity="needsYou"
          size="inline"
          className="provider-banner"
          title={providerSummary(providers ?? [], botName)}
          actions={
            <Button variant="soft" size="small" onClick={show}>
              Show me how
            </Button>
          }
        />
      )}
      {!props.onShowGuide && <ProviderSheet open={open} onClose={close} />}
    </div>
  );
}

/**
 * The guide over the window. It closes itself once the help goes: when a check
 * finds a provider that works, it says so; either way the keyboard goes back to
 * the place, since the button that opened it may be gone.
 */
export function ProviderSheet(props: { readonly open: boolean; readonly onClose: () => void }): ReactNode {
  const { open, onClose } = props;
  const { botName, snapshot } = useShell();
  const checks = useWindowProviders();
  const help = useProviderHelp();
  const toast = useToast();
  const wasShowing = useRef(help.shows);
  useEffect(() => {
    const went = wasShowing.current && !help.shows;
    wasShowing.current = help.shows;
    if (!open || help.shows) return;
    onClose();
    if (went && help.solved) toast.show({ text: `${botName} can think now.` });
    document.querySelector<HTMLElement>("main:not([hidden])")?.focus({ preventScroll: true });
  }, [open, help.shows, help.solved, onClose, toast, botName]);
  return (
    <Sheet
      open={open && help.shows}
      onClose={onClose}
      title={`${botName} needs a brain`}
      subtitle={guideIntro(botName)}
      width="wide"
      className="provider-sheet"
    >
      <ProviderGuide
        cards={providerCards(providersNeedingSetup(checks.providers ?? []))}
        checking={checks.checking}
        connected={snapshot.connection.state === "connected"}
        problem={checks.problem}
        host={checks.host}
        headingLevel={3}
        onCheck={() => void checks.check()}
      />
    </Sheet>
  );
}

/** What the guide says first, wherever it shows. */
export function guideIntro(botName: string): string {
  return `${botName} thinks with Claude or Codex, using your own account. Set up either one and ${botName} wakes right up.`;
}

/** The whole guide in a Space nobody has talked in yet, in place of its empty state. */
export function ProviderGuidePanel(): ReactNode {
  const { look, botName, snapshot } = useShell();
  const checks = useWindowProviders();
  return (
    <div className="provider-panel">
      <BotSays
        look={look}
        activity={checks.checking ? "thinking" : "needsYou"}
        size="large"
        headingLevel={2}
        title={`${botName} needs a brain`}
      >
        <p>{guideIntro(botName)}</p>
      </BotSays>
      <ProviderGuide
        cards={providerCards(providersNeedingSetup(checks.providers ?? []))}
        checking={checks.checking}
        connected={snapshot.connection.state === "connected"}
        problem={checks.problem}
        host={checks.host}
        checkVariant="soft"
        headingLevel={3}
        onCheck={() => void checks.check()}
      />
    </div>
  );
}
