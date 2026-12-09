/**
 * W8's provider guide: one card per provider with the step that gets it
 * working, then Check again. First run shows it after setup; Home and a
 * Space show it whenever the bot is set up but nothing can answer (W34).
 */
import { type ReactNode, useEffect, useId, useState } from "react";

import { Button, Card } from "../../../../ui/components/index.ts";
import { type ProviderCard, providerStatusWords, providerStep } from "@botto/core/presentation";
import type { ProviderHost } from "./useProviders.tsx";
import "./providers.css";

export interface ProviderGuideProps {
  readonly cards: readonly ProviderCard[];
  readonly checking: boolean;
  readonly connected: boolean;
  readonly problem: string | undefined;
  readonly host: ProviderHost;
  readonly onCheck: () => void;
  /** `primary` when Check again is the place's one main action. */
  readonly checkVariant?: "primary" | "soft";
  /** The cards' heading level: under the place's own heading. */
  readonly headingLevel?: 2 | 3;
  /** A quiet way out under Check again, such as first run's Not now. */
  readonly after?: ReactNode;
}

export function ProviderGuide(props: ProviderGuideProps): ReactNode {
  const { cards, checking, connected, problem, host, onCheck, checkVariant = "primary", headingLevel = 2, after } = props;
  return (
    <div className="provider-guide">
      <ul className="provider-guide__cards" aria-label="Providers">
        {cards.map((card) => (
          <li key={card.guide.driver}>
            <ProviderCardView card={card} host={host} headingLevel={headingLevel} />
          </li>
        ))}
      </ul>
      <div className="provider-guide__check">
        <Button variant={checkVariant} size="large" busy={checking} disabled={!connected} onClick={onCheck}>
          Check again
        </Button>
        {problem ? (
          <p className="provider-guide__problem" role="alert">
            {problem}
          </p>
        ) : (
          <p className="provider-guide__hint">Signed in already? Check again. Botto also checks whenever you come back to this window.</p>
        )}
        {after}
      </div>
    </div>
  );
}

function ProviderCardView(props: { readonly card: ProviderCard; readonly host: ProviderHost; readonly headingLevel: 2 | 3 }): ReactNode {
  const { card, host, headingLevel } = props;
  const { guide, state } = card;
  const command = guide.signInCommand;
  const Heading = headingLevel === 2 ? "h2" : "h3";
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 2_000);
    return () => clearTimeout(timer);
  }, [copied]);
  const copy = (command: string) => {
    void navigator.clipboard.writeText(command).then(
      () => setCopied(true),
      () => setCopied(false),
    );
  };
  // The guide can show twice at once, in a Space and its sheet, so its ids are its own.
  const headingId = `${useId()}-${guide.driver}`;
  return (
    <Card className="provider-guide__card" aria-labelledby={headingId}>
      <div className="provider-guide__head">
        <Heading className="provider-guide__name" id={headingId}>
          {guide.name}
        </Heading>
        <p className={state === "needsSignIn" ? "provider-guide__state provider-guide__state--close" : "provider-guide__state"}>
          {providerStatusWords(state)}
        </p>
      </div>
      <p className="provider-guide__step">{providerStep(state, command)}</p>
      {state === "needsSignIn" && command !== undefined && (
        <>
          <div className="provider-guide__command">
            <code>{command}</code>
            <Button size="small" onClick={() => copy(command)} aria-label={copied ? "Copied sign-in command" : `Copy ${guide.name}’s sign-in command`}>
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
