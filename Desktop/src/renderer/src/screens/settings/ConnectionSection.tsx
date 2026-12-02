/** Phone connection: the HTTPS tunnel a phone can also reach this computer by. */
import { type ReactNode, useEffect, useRef, useState } from "react";

import { Button, LinkButton, TextField, useToast } from "../../../../ui/components/index.ts";
import { useShell } from "../../../../ui/shell/index.ts";
import { pairPlace } from "../pairing/PairingScreen.tsx";
import { computer, messageOf, SettingsGroup, useHeldFocus } from "./SettingsScreen.tsx";
import { tunnelProblem } from "@botto/core/presentation";

export function ConnectionSection(): ReactNode {
  const { service, go, botName } = useShell();
  const toast = useToast();
  /** The saved tunnel; undefined until it's read. */
  const [saved, setSaved] = useState<string>();
  const [value, setValue] = useState("");
  const [error, setError] = useState<string>();
  const [saving, setSaving] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  /** The draft as typed now, so a save that finishes later never replaces newer typing. */
  const draft = useRef(value);
  draft.current = value;
  const saveButton = useRef<HTMLButtonElement>(null);
  const removeButton = useRef<HTMLButtonElement>(null);
  useHeldFocus(saving, saveButton, field);
  useHeldFocus(saving, removeButton, field);
  const mounted = useRef(false);
  useEffect(() => {
    // Set on every mount: StrictMode mounts twice in development.
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => {
    let current = true;
    service.pairingTunnel().then(
      (tunnel) => {
        if (!current) return;
        setSaved(tunnel);
        setValue(tunnel);
      },
      () => current && setSaved(""),
    );
    return () => {
      current = false;
    };
  }, [service]);

  /** Saves `origin`; the field shows the result only if it still holds `typed`, what was there when the person saved. */
  const save = (origin: string, typed: string = origin) => {
    if (saving) return;
    const problem = tunnelProblem(origin);
    if (problem) {
      setError(problem);
      field.current?.focus();
      return;
    }
    setSaving(true);
    setError(undefined);
    service
      .setPairingTunnel(origin)
      .then(() => service.pairingTunnel())
      .then(
        (tunnel) => {
          if (!mounted.current) return;
          setSaved(tunnel);
          // Show the address as saved, unless the person has typed on since.
          if (draft.current === typed) setValue(tunnel);
          toast.show(tunnel ? "Tunnel saved" : "Tunnel removed");
        },
        (failure: unknown) => {
          if (!mounted.current) return;
          setError(messageOf(failure));
          field.current?.focus();
        },
      )
      .finally(() => mounted.current && setSaving(false));
  };

  const changed = saved !== undefined && value.trim() !== saved;
  return (
    <SettingsGroup id="settings-connection" title="Phone connection">
      <form
        className="settings__row settings__row--form"
        onSubmit={(event) => {
          event.preventDefault();
          save(value);
        }}
      >
        <TextField
          ref={field}
          label="HTTPS tunnel"
          placeholder="https://botto.example.com"
          value={value}
          disabled={saved === undefined}
          spellCheck={false}
          autoCapitalize="off"
          autoComplete="off"
          onChange={(event) => {
            setValue(event.target.value);
            if (error) setError(undefined);
          }}
          hint={`A tunnel reaches ${botName} from anywhere. Enter the HTTPS address it gives this ${computer()}; phones paired afterwards try it first.`}
          {...(error ? { error } : {})}
        />
        <div className="settings__form-actions">
          <LinkButton onClick={() => go(pairPlace)}>Pair a phone…</LinkButton>
          <span className="settings__grow" />
          {saved && (
            <Button
              size="small"
              variant="ghost"
              disabled={saving}
              ref={removeButton}
              onClick={() => save("", value)}
            >
              Remove
            </Button>
          )}
          <Button size="small" variant="soft" type="submit" busy={saving} disabled={!changed} ref={saveButton}>
            Save
          </Button>
        </div>
      </form>
    </SettingsGroup>
  );
}
