/**
 * The bot's face and name, edited in place, and its look. A name saves on
 * Return or when the field loses focus; a look saves as it's picked. Each
 * shows its own error where it happened.
 */
import { type ReactNode, useEffect, useId, useRef, useState } from "react";

import { activityWords, BotFace, Button, LookPicker } from "../../../../ui/components/index.ts";
import { useShell } from "../../../../ui/shell/index.ts";

const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

export function BotHero(props: { readonly connected: boolean }): ReactNode {
  const { connected } = props;
  const { bot, botName, look, activity, service } = useShell();
  const [name, setName] = useState(botName);
  const [nameError, setNameError] = useState<string>();
  const [renaming, setRenaming] = useState(false);
  const [changingLook, setChangingLook] = useState(false);
  const [lookOpen, setLookOpen] = useState(false);
  const [lookError, setLookError] = useState<string>();
  const editing = useRef(false);
  const ids = { name: useId(), nameError: useId(), look: useId(), lookError: useId() };
  const status = activityWords(activity());

  // Another window or device renamed the bot: show it, unless the person is typing.
  useEffect(() => {
    if (!editing.current) setName(botName);
  }, [botName]);

  const commit = () => {
    const trimmed = name.trim();
    if (!trimmed) {
      setName(botName);
      return;
    }
    if (trimmed === botName || renaming) return;
    setRenaming(true);
    setNameError(undefined);
    service.renameBot(trimmed).then(
      () => setRenaming(false),
      (error: unknown) => {
        setRenaming(false);
        setNameError(`The name didn’t change: ${message(error)}`);
        setName(botName);
      },
    );
  };

  return (
    <aside className="bot-hero" aria-label={`${botName}’s name and look`}>
      <BotFace look={look} activity={activity()} size={132} halo label={`${botName}${status ? `, ${status}` : ""}`} />
      <label htmlFor={ids.name} className="b-visually-hidden">
        Name
      </label>
      <input
        id={ids.name}
        className="bot-hero__name"
        value={name}
        maxLength={40}
        spellCheck={false}
        autoComplete="off"
        disabled={!connected || !bot}
        aria-invalid={nameError ? true : undefined}
        aria-describedby={nameError ? ids.nameError : undefined}
        aria-busy={renaming || undefined}
        onFocus={() => (editing.current = true)}
        onChange={(event) => setName(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            commit();
          } else if (event.key === "Escape") {
            setName(botName);
          }
        }}
        onBlur={() => {
          editing.current = false;
          commit();
        }}
      />
      {nameError && (
        <p id={ids.nameError} className="bot-hero__error" role="alert">
          {nameError}
        </p>
      )}
      {status && <p className="bot-hero__status">{status[0]?.toUpperCase() + status.slice(1)}</p>}
      <Button
        variant="soft"
        size="small"
        aria-expanded={lookOpen}
        aria-controls={ids.look}
        disabled={!bot}
        onClick={() => setLookOpen((open) => !open)}
      >
        {lookOpen ? "Done" : "Change look"}
      </Button>
      <div id={ids.look} className="bot-hero__look" hidden={!lookOpen}>
        {lookOpen && (
          <LookPicker
            look={bot?.look}
            layout="inline"
            botName={botName}
            busy={changingLook}
            headingLevel={3}
            onChange={(next) => {
              if (changingLook) return;
              setChangingLook(true);
              setLookError(undefined);
              service.setLook(next).then(
                () => setChangingLook(false),
                (error: unknown) => {
                  setChangingLook(false);
                  setLookError(`The look didn’t change: ${message(error)}`);
                },
              );
            }}
          />
        )}
        {lookError && (
          <p id={ids.lookError} className="bot-hero__error" role="alert">
            {lookError}
          </p>
        )}
      </div>
    </aside>
  );
}
