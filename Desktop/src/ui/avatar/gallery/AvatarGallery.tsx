/**
 * The avatar gallery: a contact sheet of every catalog look, material and
 * activity, and the fixed layouts the Playwright checks compare. It reads its
 * setup from the query string and never touches the service.
 */
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import type { AvatarDefinition, AvatarMood, AvatarState } from "open-bot-avatar";
import { mountAvatar, type AvatarMaterial } from "open-bot-avatar/dom";
import { fluffy } from "open-bot-avatar/materials/fluffy";
import { glass } from "open-bot-avatar/materials/glass";

import { avatarLook, botActivities, type BotActivity } from "../activity.ts";
import { BotAvatar } from "../BotAvatar.tsx";
import { catalog, materialNames, type MaterialName } from "../catalog.ts";
import catalogData from "../catalog.json";

const params = new URLSearchParams(location.search);
const number = (name: string, fallback: number) => {
  const value = Number(params.get(name));
  return Number.isFinite(value) && value > 0 ? value : fallback;
};
const material = (params.get("material") ?? "flat") as MaterialName;
const activity = (params.get("activity") ?? "idle") as BotActivity;
const size = number("size", 72);
/** When the page opened: the start time of every activity it shows from the outset. */
const openedAt = Date.now();

export function AvatarGallery(): ReactNode {
  switch (params.get("mode")) {
    case "compare":
      return <Compare />;
    case "many":
      return <Many />;
    case "single":
      return <Single />;
    case "lifecycle":
      return <Lifecycle />;
    default:
      return <ContactSheet />;
  }
}

/** Every look in every material, then every activity for a few looks. */
function ContactSheet(): ReactNode {
  const sample = catalog.filter((look) => ["chat", "cat", "cloud", "rocket"].includes(look.id));
  return (
    <main className="gallery-sheet">
      <h1>Bot avatars</h1>
      <p>Open Bot Avatar 0.5.2, placeholder catalog. Reduced motion, so every face holds its pose.</p>
      <table>
        <thead>
          <tr>
            <th scope="col">Look</th>
            {materialNames.map((name) => (
              <th scope="col" key={name}>
                {name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {catalog.map((look) => (
            <tr key={look.id}>
              <th scope="row">{look.definition.name}</th>
              {materialNames.map((name) => (
                <td key={name}>
                  <BotAvatar look={{ definition: look.id, material: name }} size={64} reducedMotion />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <h2>Activities</h2>
      <table>
        <thead>
          <tr>
            <th scope="col">Look</th>
            {botActivities.map((name) => (
              <th scope="col" key={name}>
                {name}
                <br />
                <small>{avatarLook(name, 0).state}</small>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {sample.flatMap((look) =>
            materialNames.map((name) => (
              <tr key={`${look.id}-${name}`}>
                <th scope="row">
                  {look.definition.name} · {name}
                </th>
                {botActivities.map((cue) => (
                  <td key={cue}>
                    <BotAvatar look={{ definition: look.id, material: name }} activity={cue} activitySince={openedAt} size={64} reducedMotion />
                  </td>
                ))}
              </tr>
            )),
          )}
        </tbody>
      </table>
    </main>
  );
}

/**
 * Two grids in the same layout: the engine's own still output for the state
 * an activity maps to, and the BotAvatar component drawing that activity live
 * under reduced motion. The component grid mounts on request, so a check can
 * let the reference settle first and still catch a Turn reaction while it plays.
 */
function Compare(): ReactNode {
  const shown = avatarLook(activity, 0);
  // The activity begins as the grid appears, so a Turn reaction plays while it's captured.
  const [shownAt, setShownAt] = useState<number | undefined>(undefined);
  return (
    <main className="gallery-compare">
      <div className="grid" data-grid="reference" aria-label="Engine still output">
        {catalogData.looks.map((look) => (
          <EngineStill key={look.id} definition={look.definition as AvatarDefinition} color={look.color} state={shown.state} mood={shown.mood} />
        ))}
      </div>
      <button type="button" onClick={() => setShownAt(Date.now())}>
        Show BotAvatar
      </button>
      {shownAt !== undefined && (
        <div className="grid" data-grid="component" aria-label="BotAvatar">
          {catalog.map((look) => (
            <div className="cell" key={look.id}>
              <BotAvatar look={{ definition: look.id, material }} activity={activity} activitySince={shownAt} size={size} reducedMotion />
            </div>
          ))}
        </div>
      )}
    </main>
  );
}

/** The engine's materials, imported here rather than through Botto's map. */
const referenceMaterials: Readonly<Record<MaterialName, AvatarMaterial>> = { flat: "flat", fluffy, glass };

/** Mounts the engine directly from the catalog's data, with no Botto code between it and the page. */
function EngineStill(props: {
  readonly definition: AvatarDefinition;
  readonly color: string;
  readonly state: AvatarState;
  readonly mood: AvatarMood;
}): ReactNode {
  const host = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const avatar = mountAvatar(host.current!, {
      definition: props.definition,
      color: props.color,
      material: referenceMaterials[material],
      state: props.state,
      mood: props.mood,
      still: true,
      label: "",
    });
    return () => avatar.destroy();
  }, [props.definition, props.color, props.state, props.mood]);
  return (
    <div className="cell">
      <div ref={host} style={{ width: size, height: size }} />
    </div>
  );
}

/** Many live avatars, all on screen, cycling through activities. */
function Many(): ReactNode {
  const count = number("count", 60);
  const rows = Array.from({ length: count }, (_, index) => {
    const look = catalog[index % catalog.length]!;
    const cue = botActivities[index % botActivities.length]!;
    return { key: index, look, cue };
  });
  return (
    <main className="gallery-many">
      <ul>
        {rows.map((row) => (
          <li key={row.key}>
            <BotAvatar look={{ definition: row.look.id, material }} activity={row.cue} size={size} />
            <span>
              {row.look.definition.name} · {row.cue}
            </span>
          </li>
        ))}
      </ul>
    </main>
  );
}

/**
 * One avatar whose activity changes by button, as a screen would change it.
 * Only "Another turn succeeded" gives a start time; otherwise the component's
 * own clock decides.
 */
function Lifecycle(): ReactNode {
  const [current, setCurrent] = useState<BotActivity>(activity);
  const [since, setSince] = useState<number | undefined>(undefined);
  const [mount, setMount] = useState(0);
  return (
    <main className="gallery-lifecycle">
      <BotAvatar
        key={mount}
        look={{ definition: params.get("look") ?? "chat", material }}
        activity={current}
        activitySince={since}
        size={size}
        label="Lifecycle bot"
      />
      <div role="group" aria-label="Activity">
        {botActivities.map((name) => (
          <button type="button" key={name} aria-pressed={name === current} onClick={() => setCurrent(name)}>
            {name}
          </button>
        ))}
        <button
          type="button"
          onClick={() => {
            setCurrent("succeeded");
            setSince(Date.now());
          }}
        >
          Another turn succeeded
        </button>
        <button type="button" onClick={() => setMount((n) => n + 1)}>
          Remount
        </button>
      </div>
    </main>
  );
}

/** One avatar, for motion checks. */
function Single(): ReactNode {
  const reduced = params.get("reduced");
  return (
    <main className="gallery-single">
      <BotAvatar
        look={{ definition: params.get("look") ?? "chat", material }}
        activity={activity}
        activitySince={openedAt}
        size={size}
        reducedMotion={reduced === "true" ? true : reduced === "false" ? false : "system"}
        label="Test bot"
      />
    </main>
  );
}
