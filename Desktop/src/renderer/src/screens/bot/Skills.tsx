/** The bot's skills: each opens to read in a sheet. */
import { type ReactNode, useEffect, useId, useState } from "react";

import { Button, ListRow, LoadingState, Sheet } from "../../../../ui/components/index.ts";
import { Icon } from "../../../../ui/icons.tsx";
import { useShell } from "../../../../ui/shell/index.ts";
import { Markdown } from "../../replies/index.ts";
import { skillFile, skillName } from "@botto/core/presentation";

export function Skills(props: { readonly skills: readonly string[] }): ReactNode {
  const { skills } = props;
  const { botName } = useShell();
  const [open, setOpen] = useState<string>();
  const heading = useId();
  return (
    <section className="bot-section" aria-labelledby={heading}>
      <h2 id={heading} className="bot-section__title">
        Skills
      </h2>
      <p className="bot-section__blurb">
        {skills.length === 0
          ? `Skills teach ${botName} how to do particular jobs. Ask ${botName} to learn one, and it shows up here.`
          : `Jobs ${botName} knows how to do. Ask ${botName} in any Space to learn another.`}
      </p>
      {skills.length > 0 && (
        <ul className="bot-rows">
          {skills.map((skill) => (
            <li key={skill}>
              <ListRow title={skillName(skill)} trailing={<Icon name="chevronRight" size={14} />} onClick={() => setOpen(skill)} />
            </li>
          ))}
        </ul>
      )}
      <Sheet open={open !== undefined} onClose={() => setOpen(undefined)} title={open ? skillName(open) : ""} subtitle="Skill" width="wide">
        {open !== undefined && <SkillText path={open} />}
      </Sheet>
    </section>
  );
}

function SkillText(props: { readonly path: string }): ReactNode {
  const { service } = useShell();
  const [read, setRead] = useState<{ readonly text?: string; readonly error?: string }>({});
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let current = true;
    setRead({});
    service.readSkill(skillFile(props.path)).then(
      (text) => current && setRead({ text }),
      (error: unknown) => current && setRead({ error: error instanceof Error ? error.message : String(error) }),
    );
    return () => {
      current = false;
    };
  }, [service, props.path, attempt]);
  if (read.text !== undefined) {
    return (
      <div className="bot-skill">
        <Markdown source={read.text} />
      </div>
    );
  }
  if (read.error !== undefined) {
    return (
      <div className="bot-skill__error" role="alert">
        <p>This skill didn’t open: {read.error}</p>
        <Button variant="soft" size="small" onClick={() => setAttempt((n) => n + 1)}>
          Try again
        </Button>
      </div>
    );
  }
  return <LoadingState label="Opening the skill…" />;
}
