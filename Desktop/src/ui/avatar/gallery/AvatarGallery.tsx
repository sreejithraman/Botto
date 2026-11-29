/**
 * The avatar gallery: a contact sheet of every catalog look, material and
 * activity, and the fixed layouts the Playwright checks compare. It reads its
 * setup from the query string and never touches the service.
 */
import { useLayoutEffect, useRef, type ReactNode } from "react";
import { mountAvatar } from "open-bot-avatar/dom";

import { avatarLook, botActivities, type BotActivity } from "../activity.ts";
import { BotAvatar } from "../BotAvatar.tsx";
import { catalog, materialNames, resolveLook, type MaterialName } from "../catalog.ts";
import { engineMaterials } from "../materials.ts";

const params = new URLSearchParams(location.search);
const number = (name: string, fallback: number) => {
  const value = Number(params.get(name));
  return Number.isFinite(value) && value > 0 ? value : fallback;
};
const material = (params.get("material") ?? "flat") as MaterialName;
const activity = (params.get("activity") ?? "idle") as BotActivity;
const size = number("size", 72);

export function AvatarGallery(): ReactNode {
  switch (params.get("mode")) {
    case "compare":
      return <Compare />;
    case "many":
      return <Many />;
    case "single":
      return <Single />;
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
                    <BotAvatar look={{ definition: look.id, material: name }} activity={cue} activitySince={Date.now()} size={64} reducedMotion />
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
 * under reduced motion.
 */
function Compare(): ReactNode {
  const shown = avatarLook(activity, 0);
  return (
    <main className="gallery-compare">
      <div className="grid" data-grid="reference" aria-label="Engine still output">
        {catalog.map((look) => (
          <EngineStill key={look.id} id={look.id} state={shown.state} mood={shown.mood} />
        ))}
      </div>
      <div className="grid" data-grid="component" aria-label="BotAvatar">
        {catalog.map((look) => (
          <div className="cell" key={look.id}>
            <BotAvatar look={{ definition: look.id, material }} activity={activity} activitySince={Date.now()} size={size} reducedMotion />
          </div>
        ))}
      </div>
    </main>
  );
}

/** Mounts the engine directly, with no Botto code between it and the page. */
function EngineStill(props: { readonly id: string; readonly state: string; readonly mood: string }): ReactNode {
  const host = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const look = resolveLook({ definition: props.id });
    const avatar = mountAvatar(host.current!, {
      definition: look.definition,
      color: look.color,
      material: engineMaterials[material],
      state: props.state as never,
      mood: props.mood as never,
      still: true,
      label: "",
    });
    return () => avatar.destroy();
  }, [props.id, props.state, props.mood]);
  return (
    <div className="cell">
      <div ref={host} style={{ width: size, height: size }} />
    </div>
  );
}

/** Many live avatars in list rows, cycling through activities. */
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

/** One avatar, for motion checks. */
function Single(): ReactNode {
  const reduced = params.get("reduced");
  return (
    <main className="gallery-single">
      <BotAvatar
        look={{ definition: params.get("look") ?? "chat", material }}
        activity={activity}
        activitySince={Date.now()}
        size={size}
        reducedMotion={reduced === "true" ? true : reduced === "false" ? false : "system"}
        label="Test bot"
      />
    </main>
  );
}
