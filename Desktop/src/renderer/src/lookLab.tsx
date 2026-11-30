/**
 * The look lab: the look picker on the running service, saving the way the
 * bot page (W12) and first run (W8) will. It exists for the picker's
 * keyboard checks until those screens host it, and is never linked from the
 * window.
 *
 * A bot with a saved look saves every change at once (`setLook`). A bot with
 * none, or no bot yet, gets an unsaved roll that only "Set up" saves
 * (`setUpBot`), as W21-D2 decides.
 */
import { StrictMode, type ReactNode, useState } from "react";
import { createRoot } from "react-dom/client";

import type { BotLook } from "../../contract/model.ts";
import { rollLook } from "../../core/look.ts";
import { Button, LookPicker, TextField } from "../../ui/components/index.ts";
import "../../ui/styles.ts";
import "./lookLab.css";
import { service, useServiceSnapshot } from "./service.ts";

function LookLab(): ReactNode {
  const { snapshot, loaded } = useServiceSnapshot();
  const [proposed, setProposed] = useState<BotLook>(() => rollLook());
  const [name, setName] = useState("Pip");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const bot = snapshot.bot;
  const run = async (label: string, work: () => Promise<unknown>) => {
    setBusy(true);
    setStatus("");
    try {
      await work();
      setStatus(label);
    } catch (error) {
      setStatus(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  };
  if (!loaded) return null;
  return (
    <main className="look-lab" aria-label="Look lab">
      <h1>Look lab</h1>
      {bot?.look ? (
        <LookPicker look={bot.look} botName={bot.name} busy={busy} onChange={(look) => void run("Saved.", () => service.setLook(look))} headingLevel={2} />
      ) : (
        <>
          <TextField label="Name" value={name} onChange={(event) => setName(event.currentTarget.value)} />
          <LookPicker look={proposed} layout="step" botName={name} busy={busy} onChange={setProposed} headingLevel={2} />
          <Button variant="primary" busy={busy} onClick={() => void run("Set up.", () => service.setUpBot({ name, look: proposed }))}>
            Set up
          </Button>
        </>
      )}
      <p role="status">{status}</p>
    </main>
  );
}

const root = document.getElementById("root");
if (!root) throw new Error("Missing #root");
createRoot(root).render(
  <StrictMode>
    <LookLab />
  </StrictMode>,
);
