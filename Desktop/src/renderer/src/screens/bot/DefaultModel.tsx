/** The model new Spaces start with; each Space can still switch its own. */
import { type ReactNode, useEffect, useId, useState } from "react";

import type { ModelOption } from "@botto/core/contract";
import { MenuButton } from "../../../../ui/components/index.ts";
import { useShell } from "../../../../ui/shell/index.ts";
import { useWindowProviders } from "../providers/useProviders.tsx";
import { defaultModelOf } from "@botto/core/presentation";

export function DefaultModel(props: { readonly connected: boolean }): ReactNode {
  const { connected } = props;
  const { service, bot } = useShell();
  // A provider that just started working brings its models.
  const { becameReady, canReadModels } = useWindowProviders();
  const heading = useId();
  const [models, setModels] = useState<readonly ModelOption[]>();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string>();

  useEffect(() => {
    if (!canReadModels) return;
    let current = true;
    service.listModels().then(
      (options) => current && setModels(options),
      () => current && setModels((known) => known ?? []),
    );
    return () => {
      current = false;
    };
  }, [service, canReadModels, becameReady]);

  const chosen = defaultModelOf(bot?.defaultModel, models ?? []);
  const choose = (model: ModelOption | null) => {
    if (saving) return;
    setSaving(true);
    setError(undefined);
    service.setDefaultModel(model).then(
      () => setSaving(false),
      (caught: unknown) => {
        setSaving(false);
        setError(`The default model didn’t change: ${caught instanceof Error ? caught.message : String(caught)}`);
      },
    );
  };
  const isChosen = (option: ModelOption) => chosen?.option?.id === option.id;

  return (
    <section className="bot-section" aria-labelledby={heading}>
      <h2 id={heading} className="bot-section__title">
        Default model
      </h2>
      <p className="bot-section__blurb">New Spaces start with this. Each Space can switch from the model button by its message box.</p>
      <div className="bot-model">
        <MenuButton
          label="Default model"
          text={
            <>
              <span className="b-visually-hidden">Default model: </span>
              {saving ? "Saving…" : (chosen?.label ?? "Automatic")}
            </>
          }
          icon="chevronDown"
          items={[
            { id: "automatic", label: "Automatic", checked: chosen === undefined, disabled: !connected || saving, onSelect: () => choose(null) },
            ...(chosen && !chosen.option
              ? [{ id: "current", label: chosen.label, checked: true, disabled: true, onSelect: () => {} }]
              : []),
            ...(models ?? []).map((option) => ({
              id: option.id,
              label: `${option.label} · ${option.providerName}`,
              checked: isChosen(option),
              disabled: !connected || saving,
              onSelect: () => choose(option),
            })),
          ]}
        />
        {models !== undefined && models.length === 0 && (
          <p className="bot-section__quiet">No models yet. Set up a model provider, and its models show up here.</p>
        )}
      </div>
      {error && (
        <p className="bot-section__error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
