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

import type { BotLook, TextureId } from "../../../contract/model.ts";
import { avatarLook, botActivities, type BotActivity } from "../activity.ts";
import { BotAvatar } from "../BotAvatar.tsx";
import { type CatalogShape, type MaterialName, shapes, swatch, textureIds } from "../catalog.ts";

const params = new URLSearchParams(location.search);
const number = (name: string, fallback: number) => {
  const value = Number(params.get(name));
  return Number.isFinite(value) && value > 0 ? value : fallback;
};
/** `texture` names any texture; `material` (the engine comparisons) names one of the engine's own. */
const texture = (params.get("texture") ?? params.get("material") ?? "flat") as TextureId;
const material = (["flat", "fluffy", "glass"].includes(texture) ? texture : "flat") as MaterialName;
const activity = (params.get("activity") ?? "idle") as BotActivity;
const size = number("size", 72);
/** A catalog shape as a saved look, in its own colour unless given one. */
function lookFor(shape: CatalogShape, finish: TextureId = texture, color = shape.color): BotLook {
  return { v: 2, shape: shape.id, definition: shape.definition, color, texture: finish, origin: "chosen" };
}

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
    case "sizes":
      return <Sizes />;
    default:
      return <ContactSheet />;
  }
}

/** Every shape in every texture, then every activity for a few shapes. */
function ContactSheet(): ReactNode {
  const sample = shapes.filter((look) => ["bot", "cat", "jelly", "rocket"].includes(look.id));
  return (
    <main className="gallery-sheet">
      <h1>Bot avatars</h1>
      <p>Open Bot Avatar 0.5.2, Botto's catalog (W20-D1): 26 shapes in their own colours, 5 textures. Reduced motion, so every face holds its pose.</p>
      <table>
        <thead>
          <tr>
            <th scope="col">Look</th>
            {textureIds.map((name) => (
              <th scope="col" key={name}>
                {name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {shapes.map((look) => (
            <tr key={look.id}>
              <th scope="row">{look.name}</th>
              {textureIds.map((name) => (
                <td key={name}>
                  <BotAvatar look={lookFor(look, name)} size={64} reducedMotion />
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
            textureIds.map((name) => (
              <tr key={`${look.id}-${name}`}>
                <th scope="row">
                  {look.name} · {name}
                </th>
                {botActivities.map((cue) => (
                  <td key={cue}>
                    <BotAvatar look={lookFor(look, name)} activity={cue} activitySince={openedAt} size={64} reducedMotion />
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
        {shapes.map((look) => (
          <EngineStill key={look.id} definition={look.definition as AvatarDefinition} color={look.color} state={shown.state} mood={shown.mood} />
        ))}
      </div>
      <button type="button" onClick={() => setShownAt(Date.now())}>
        Show BotAvatar
      </button>
      {shownAt !== undefined && (
        <div className="grid" data-grid="component" aria-label="BotAvatar">
          {shapes.map((look) => (
            <div className="cell" key={look.id}>
              <BotAvatar look={lookFor(look, material)} activity={activity} activitySince={shownAt} size={size} reducedMotion />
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
    const look = shapes[index % shapes.length]!;
    const cue = botActivities[index % botActivities.length]!;
    return { key: index, look, cue };
  });
  return (
    <main className="gallery-many">
      <ul>
        {rows.map((row) => (
          <li key={row.key}>
            <BotAvatar look={lookFor(row.look)} activity={row.cue} size={size} />
            <span>
              {row.look.name} · {row.cue}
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
        look={lookFor(shapeNamed(params.get("look")))}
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
        look={lookFor(shapeNamed(params.get("look")))}
        activity={activity}
        activitySince={openedAt}
        size={size}
        reducedMotion={reduced === "true" ? true : reduced === "false" ? false : "system"}
        label="Test bot"
      />
    </main>
  );
}

function shapeNamed(id: string | null): CatalogShape {
  return shapes.find((shape) => shape.id === id) ?? shapes[0]!;
}

/**
 * Every shape at the sizes screens draw it: a list row (22), a message (28)
 * and the toolbar (30), then a tile (72). One texture per page, `texture=`,
 * on Botto's paper in `theme=light` (default) or `theme=dark`. `sizes=22,48`
 * picks other sizes; `color=lemon` draws every shape in that palette colour.
 */
function Sizes(): ReactNode {
  const requestedSizes = params.get("sizes")?.split(",").map(Number).filter((px) => Number.isFinite(px) && px > 0);
  const sizes = requestedSizes?.length ? [...new Set(requestedSizes)] : [22, 28, 30, 72];
  const color = swatch(params.get("color") ?? "")?.hex;
  return (
    <main className="gallery-sizes" data-theme={params.get("theme") === "dark" ? "dark" : "light"}>
      <h1>Every shape at screen sizes · {texture}</h1>
      <table>
        <thead>
          <tr>
            <th scope="col">Shape</th>
            {sizes.map((px) => (
              <th scope="col" key={px}>
                {px}px
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {shapes.map((shape) => (
            <tr key={shape.id}>
              <th scope="row">{shape.name}</th>
              {sizes.map((px) => (
                <td key={px}>
                  <BotAvatar look={lookFor(shape, texture, color)} size={px} still />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </main>
  );
}
