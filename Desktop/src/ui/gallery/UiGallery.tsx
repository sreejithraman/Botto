/**
 * Every token and component on one page, in light or dark (`?theme=dark`).
 * `tests/e2e/gallery.spec.ts` screenshots it and checks its accessibility tree.
 * Each section has an id, so a check can capture one at a time.
 */
import { type ReactNode, useState } from "react";

import type { BotLook, OutputFile, RequestResponse, ServiceSnapshot, Space } from "../../contract/model.ts";
import { botActivities, catalogShape } from "../avatar/index.ts";
import {
  BotFace,
  BotSays,
  Button,
  Card,
  ComposerFrame,
  ConnectionBanner,
  Count,
  Dialog,
  Dot,
  EmptyState,
  EngineProblem,
  ErrorState,
  FindOrStart,
  IconButton,
  Kbd,
  LinkButton,
  ListRow,
  LookPicker,
  LoadingState,
  MenuButton,
  NeedsYouCard,
  SearchField,
  Section,
  Segmented,
  Sheet,
  Switch,
  Tag,
  TextArea,
  TextField,
  Tile,
  Toast,
  ToastProvider,
  TurnFailureNotice,
  UncertainSendNotice,
  useToast,
} from "../components/index.ts";
import { Icon, iconNames } from "../icons.tsx";
import { AppShell } from "../shell/AppShell.tsx";
import { memoryHistory } from "../shell/history.ts";
import type { ScreenRoute } from "../shell/routes.ts";
import { color, elevation, radius, space, type, typeface } from "../tokens/tokens.ts";
import { kebab } from "../tokens/render.ts";
import { approval, idleService, pipLook, question, sampleLog, snapshot, spaces, unsupported } from "./fixtures.ts";

const look = pipLook;
const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export function UiGallery(): ReactNode {
  return (
    <ToastProvider>
      <main className="gallery" aria-label="Botto design system">
        <header className="gallery__header">
          <h1>Botto design system</h1>
          <p>Direction A · Home: warm paper, action orange, Allo. Tokens and components for every screen.</p>
        </header>
        <Colors />
        <Type />
        <Measures />
        <Buttons />
        <Fields />
        <Find />
        <Marks />
        <Faces />
        <Looks />
        <NeedsYou />
        <Lists />
        <Problems />
        <States />
        <Composers />
        <Overlays />
        <Windows />
      </main>
    </ToastProvider>
  );
}

function Block(props: { readonly id: string; readonly title: string; readonly children: ReactNode; readonly note?: string }): ReactNode {
  return (
    <section id={props.id} className="gallery__block" aria-labelledby={`${props.id}-title`}>
      <h2 id={`${props.id}-title`}>{props.title}</h2>
      {props.note && <p className="gallery__note">{props.note}</p>}
      {props.children}
    </section>
  );
}

function Colors(): ReactNode {
  return (
    <Block id="colors" title="Colour" note="Each swatch is the live token; its iOS asset is named where one exists.">
      <ul className="gallery__swatches">
        {Object.entries(color).map(([name, token]) => (
          <li key={name}>
            <span className="gallery__swatch" style={{ background: `var(--color-${kebab(name)})` }} />
            <b>{name}</b>
            <span>{"asset" in token ? token.asset : "desktop"}</span>
          </li>
        ))}
      </ul>
    </Block>
  );
}

function Type(): ReactNode {
  return (
    <Block id="type" title="Type" note="Allo, bundled, at two roundnesses. Styles are named after iOS text styles; iOS maps each onto Dynamic Type.">
      <div className="gallery__faces">
        {([typeface.display, typeface.text] as const).map((face) => (
          <p key={face.family} style={{ fontFamily: `"${face.family}"` }}>
            <span className="gallery__label">
              {face.family} · ROND {face.rond}
            </span>
            <span className="gallery__face-sample">Good evening</span>
            <span>Here is a first plan. Day 2 could start at the viewpoints.</span>
            <span className="gallery__figures">0123456789 · 11:10 · 3 of 12</span>
          </p>
        ))}
      </div>
      <div className="gallery__type">
        {Object.entries(type).map(([name, token]) => (
          <p key={name} style={{ font: `var(--type-${kebab(name)})`, letterSpacing: `var(--type-${kebab(name)}-tracking)` }}>
            <span className="gallery__label">
              {name} · {token.size}/{token.weight}
            </span>
            Good morning, Pip is here.
          </p>
        ))}
      </div>
    </Block>
  );
}

function Measures(): ReactNode {
  return (
    <Block id="measures" title="Spacing, radius and elevation">
      <div className="gallery__row gallery__row--end">
        {Object.entries(space)
          .filter(([, value]) => value > 0)
          .map(([key, value]) => (
            <span key={key} className="gallery__space">
              <i style={{ width: value, height: value }} />
              {key}
            </span>
          ))}
      </div>
      <div className="gallery__row">
        {Object.entries(radius).map(([name, value]) => (
          <span key={name} className="gallery__radius" style={{ borderRadius: Math.min(value, 40) }}>
            {name}
          </span>
        ))}
      </div>
      <div className="gallery__row">
        {Object.keys(elevation).map((level) => (
          <span key={level} className="gallery__elevation" style={{ boxShadow: `var(--elevation-${level})` }}>
            elevation {level}
          </span>
        ))}
      </div>
    </Block>
  );
}

function Buttons(): ReactNode {
  return (
    <Block id="buttons" title="Buttons">
      <div className="gallery__row">
        <Button variant="primary" size="large">
          Try again
        </Button>
        <Button variant="primary">Start</Button>
        <Button variant="primary" size="small">
          Reconnect
        </Button>
        <Button variant="soft" icon="plus">
          New space
        </Button>
        <Button variant="ghost">Show details</Button>
        <Button variant="primary" busy>
          Saving
        </Button>
        <Button variant="soft" disabled>
          Disabled
        </Button>
        <LinkButton>Name it</LinkButton>
      </div>
      <div className="gallery__row">
        <IconButton icon="plus" label="Attach a file" />
        <IconButton icon="more" label="More actions" />
        <IconButton icon="arrowUp" label="Send" variant="action" />
        <IconButton icon="arrowUp" label="Send (nothing written)" variant="action" disabled />
        <IconButton icon="stop" label="Stop" variant="stop" />
      </div>
      <div className="gallery__row gallery__icons" aria-label="Icons" role="group">
        {iconNames.map((name) => (
          <span key={name} title={name}>
            <Icon name={name} size={18} />
          </span>
        ))}
      </div>
    </Block>
  );
}

function Fields(): ReactNode {
  return (
    <Block id="fields" title="Fields">
      <div className="gallery__grid">
        <TextField label="Name" defaultValue="Pip" hint="You can change this later." />
        <TextField label="t3 executable" defaultValue="/opt/t3" error="There’s no t3 there. Pick the file again." />
        <TextArea label="Personality" defaultValue={"Warm, brief and practical.\nAsks before doing anything irreversible."} />
        <div>
          <SearchField label="Search Spaces and files" placeholder="Search spaces and files" shortcut="⌘K" />
        </div>
      </div>
    </Block>
  );
}

const galleryFiles: readonly OutputFile[] = [
  { name: "Kitchen quotes.md", relativePath: "outputs/kitchen-quotes.md", mimeType: "text/markdown" },
  { name: "Kyoto itinerary.md", relativePath: "outputs/kyoto-itinerary.md", mimeType: "text/markdown" },
];

/** The find-or-start field, live on the gallery's sample Spaces: what each choice would do shows below it. */
function Find(): ReactNode {
  const [list, setList] = useState<readonly Space[]>(spaces);
  const [last, setLast] = useState("Nothing chosen yet.");
  const started = list.length - spaces.length;
  const actions = {
    spaces: list,
    botName: "Pip",
    listFiles: async () => galleryFiles,
    createSpace: async (title: string) => {
      const made: Space = { ...spaces[2]!, id: `new-${title}`, title, isUnread: false, preview: "", hasMessages: false };
      setList((current) => [...current, made]);
      return made;
    },
    openSpace: (id: string) => setLast(`Opened ${id.startsWith("new-") ? id.slice(4) : (spaces.find((space) => space.id === id)?.title ?? id)}.`),
    openFile: async (file: OutputFile) => setLast(`Previewed ${file.name}.`),
  };
  return (
    <Block id="find" title="Find or start" note="Finds Spaces by name or what was said, and the bot's files; Return on a new name starts a Space.">
      <div className="gallery__split">
        <FindOrStart {...actions} />
        <div>
          <FindOrStart {...actions} size="compact" />
        </div>
      </div>
      <p className="gallery__note" role="status" aria-label="Last choice">
        {last} Started here: {started}.
      </p>
    </Block>
  );
}

function Marks(): ReactNode {
  const [on, setOn] = useState(true);
  const [mode, setMode] = useState<"new" | "ask">("new");
  return (
    <Block id="marks" title="Marks and small controls">
      <div className="gallery__row">
        <Count value={2} label="2 requests need you" />
        <Tag tone="needsYou">Needs you</Tag>
        <Tag tone="working">Working</Tag>
        <Tag tone="unsure">Not confirmed</Tag>
        <Tag>Pinned</Tag>
        <Dot label="unread" />
        <Dot tone="running" label="connected" />
        <Kbd>⌘K</Kbd>
        <Kbd>⇧⌘H</Kbd>
      </div>
      <div className="gallery__row">
        <Segmented
          label="Where to start"
          value={mode}
          onChange={setMode}
          options={[
            { value: "new", label: "New space", icon: "plus" },
            { value: "ask", label: "Ask in Main Space" },
          ]}
        />
        <div className="gallery__switch">
          <Switch label="Notifications" checked={on} onChange={setOn} />
        </div>
      </div>
    </Block>
  );
}

function Faces(): ReactNode {
  return (
    <Block id="faces" title="The bot's face and speech" note="W5's BotAvatar, framed: halo, Activity cues and the speech bubble.">
      <div className="gallery__row gallery__row--end">
        {botActivities.map((activity) => (
          <span key={activity} className="gallery__face">
            <BotFace look={look} activity={activity} size={56} still label={`Pip, ${activity}`} />
            <span>{activity}</span>
          </span>
        ))}
      </div>
      <div className="gallery__stack">
        <BotSays look={look} title="Good morning" headingLevel={2}>
          <p>Kitchen renovation needs a decision from you. There’s news in Japan trip.</p>
        </BotSays>
        <BotSays look={look} size="small" title="Saved to your outputs." />
      </div>
    </Block>
  );
}

/** The look picker as first run and the bot page show it. Picks here change only this page. */
function Looks(): ReactNode {
  const [step, setStep] = useState<BotLook>(pipLook);
  const [inline, setInline] = useState<BotLook>({ ...pipLook, shape: "cat", definition: catalogShape("cat")!.definition, color: "#f8a01c", texture: "sticker" });
  return (
    <Block id="looks" title="The look picker" note="Shape, colour and texture, and Surprise me. First run shows it as a step; the bot page inline.">
      <div className="gallery__stack">
        <div className="gallery__look">
          <h3 className="gallery__caption">First run</h3>
          <LookPicker look={step} onChange={setStep} layout="step" botName="Pip" headingLevel={4} />
        </div>
        <div className="gallery__look">
          <h3 className="gallery__caption">Bot page</h3>
          <LookPicker look={inline} onChange={setInline} botName="Pip" headingLevel={4} />
        </div>
      </div>
    </Block>
  );
}

function NeedsYou(): ReactNode {
  const answer = async (_response: RequestResponse) => wait(1500);
  const refuse = async () => {
    await wait(300);
    throw Object.assign(new Error("lost"), { code: "uncertain" });
  };
  return (
    <Block id="needs-you" title="Needs-you cards" note="Answered right on the card. The last one fails, to show the kept answer.">
      <div className="gallery__cards">
        <NeedsYouCard request={approval} where="Kitchen renovation" when="10m" onRespond={answer} />
        <NeedsYouCard request={question} where="Kitchen renovation" when="10m" onRespond={refuse} />
        <NeedsYouCard request={unsupported} where="Kitchen renovation" when="2h" onRespond={answer} onOpen={() => {}} />
      </div>
    </Block>
  );
}

function Lists(): ReactNode {
  return (
    <Block id="lists" title="Rows, tiles and cards">
      <div className="gallery__split">
        <Section title="While you were away" headingLevel={3}>
          <ul className="gallery__list">
            <li>
              <ListRow
                leading={<BotFace look={look} size={22} />}
                title="Main Space"
                subtitle="Morning! Your week is planned — three things need a decision."
                unread
              />
            </li>
            <li>
              <ListRow title="Japan trip" subtitle="Found three ryokan under ¥30k a night." unread current />
            </li>
            <li>
              <ListRow title="Running plan" subtitle="Rebuilding next week around your race…" trailing={<span>now</span>} />
            </li>
          </ul>
        </Section>
        <div className="gallery__cards">
          <Card tone="surface">A surface card sits quietly on paper.</Card>
          <Card tone="raised">A raised card floats.</Card>
          <Card tone="tint">A tinted card needs the person.</Card>
        </div>
      </div>
      <div className="gallery__tiles">
        <Tile
          hero
          kicker="Main Space"
          title="Pip"
          face={<BotFace look={look} size={64} />}
          preview="Morning! Your week is planned — three things need a decision."
          unread
          onOpen={() => {}}
        />
        <Tile
          title="Kitchen renovation"
          preview="Can I run the quote comparison?"
          footer={<Tag tone="needsYou">Needs you</Tag>}
          unread
          onOpen={() => {}}
          menu={<SpaceMenu title="Kitchen renovation" />}
        />
        <Tile title="Running plan" preview="Rebuilding next week around your race…" footer={<Tag tone="working">Working</Tag>} onOpen={() => {}} />
        <Tile title="Book club" preview="Next pick: “The Overstory”." footer={<span>Nov 12</span>} current onOpen={() => {}} />
      </div>
    </Block>
  );
}

function SpaceMenu(props: { readonly title: string }): ReactNode {
  return (
    <MenuButton
      label={`Actions for ${props.title}`}
      align="end"
      items={[
        { id: "rename", label: "Rename", onSelect: () => {} },
        { id: "pin", label: "Pin", icon: "pin", onSelect: () => {} },
        { id: "read", label: "Mark as read", onSelect: () => {} },
        "separator",
        { id: "archive", label: "Archive", destructive: true, onSelect: () => {} },
      ]}
    />
  );
}

function Problems(): ReactNode {
  return (
    <Block id="problems" title="Problems the bot speaks" note="Engine, connection, uncertain send and a failed turn. Each has one fix.">
      <div className="gallery__stack">
        <EngineProblem
          look={look}
          botName="Pip"
          reason="The t3 path in Botto Settings must point to an executable file."
          onRetry={() => {}}
          onOpenSettings={() => {}}
          loadDetails={async () => sampleLog}
        />
        <ConnectionBanner look={look} botName="Pip" state="disconnected" onReconnect={() => {}} />
        <ConnectionBanner look={look} botName="Pip" state="connecting" onReconnect={() => {}} />
        <div className="gallery__conversation">
          <p className="gallery__bubble">Book the Kyoto ryokan for April 8–11, please.</p>
          <Tag tone="unsure">Not confirmed</Tag>
          <UncertainSendNotice look={look} botName="Pip" onCheck={() => {}} onSendAgain={() => {}} />
        </div>
        <div className="gallery__conversation">
          <p className="gallery__bubble">Plan day two in Lisbon.</p>
          <TurnFailureNotice look={look} title="I couldn’t reach Claude." details="fetch failed: ECONNRESET">
            <p>Check this Mac’s internet connection, then send your message again.</p>
          </TurnFailureNotice>
        </div>
      </div>
    </Block>
  );
}

function States(): ReactNode {
  return (
    <Block id="states" title="Empty, loading and error states">
      <div className="gallery__split">
        <Card tone="surface">
          <EmptyState title="Nothing here yet" look={look} compact actions={<Button variant="primary">Start a Space</Button>}>
            <p>Spaces you start show up here.</p>
          </EmptyState>
        </Card>
        <Card tone="surface">
          <EmptyState title="No files yet" compact headingLevel={3}>
            <p>Files Pip makes or you share land here.</p>
          </EmptyState>
        </Card>
        <Card tone="surface">
          <LoadingState label="Opening Kitchen renovation…" />
        </Card>
      </div>
      <ErrorState look={look} title="That Space didn’t open" actions={<Button variant="primary">Try again</Button>}>
        <p>Pip couldn’t read its history. Your draft is safe.</p>
      </ErrorState>
    </Block>
  );
}

function Composers(): ReactNode {
  const [draft, setDraft] = useState("Also move the dentist to Friday?");
  const [home, setHome] = useState("");
  const [pill, setPill] = useState("");
  return (
    <Block id="composer" title="Composer frame" note="The conversation fills its slots: attach, the model menu, chips.">
      <div className="gallery__stack">
        <ComposerFrame
          size="large"
          label="What are we getting into?"
          value={home}
          onChange={setHome}
          onSubmit={() => setHome("")}
          leading={
            <Segmented
              label="Where to start"
              value="new"
              onChange={() => {}}
              options={[
                { value: "new", label: "New space", icon: "plus" },
                { value: "ask", label: "Ask in Main Space" },
              ]}
            />
          }
          trailing={<span className="gallery__hint">↵ to start</span>}
        />
        <ComposerFrame
          label="Message Pip"
          value={draft}
          onChange={setDraft}
          onSubmit={() => setDraft("")}
          leading={<IconButton icon="plus" label="Attach a file" />}
          trailing={<MenuButton label="Model" text="Claude Opus" upward align="end" items={[{ id: "opus", label: "Claude Opus", checked: true, onSelect: () => {} }, { id: "gpt", label: "GPT Codex", checked: false, onSelect: () => {} }]} />}
        />
        <ComposerFrame
          size="pill"
          label="Message Pip in a Space"
          placeholder="Message"
          value={pill}
          onChange={setPill}
          onSubmit={() => setPill("")}
          leading={<IconButton icon="plus" label="Attach a file" />}
        />
        <ComposerFrame size="pill" label="Message Pip, pill while it works" placeholder="Message" value="" onChange={() => {}} onSubmit={() => {}} onStop={() => {}} />
        <ComposerFrame label="Message Pip, while it works" value="" onChange={() => {}} onSubmit={() => {}} onStop={() => {}} />
        <ComposerFrame label="Message Pip, sending" value="Book it." onChange={() => {}} onSubmit={() => {}} sending note="Connecting… your message is kept." />
        <ComposerFrame label="Message Pip, files over it" value="" onChange={() => {}} onSubmit={() => {}} dropping />
      </div>
    </Block>
  );
}

function Overlays(): ReactNode {
  const [sheet, setSheet] = useState(false);
  const [dialog, setDialog] = useState(false);
  const toast = useToast();
  return (
    <Block id="overlays" title="Menus, sheets, dialogs and toasts">
      <div className="gallery__row">
        <SpaceMenu title="Japan trip" />
        <Button onClick={() => setSheet(true)}>Open a sheet</Button>
        <Button onClick={() => setDialog(true)}>Open a dialog</Button>
        <Button onClick={() => toast.show({ text: "Archived Japan trip", action: { label: "Undo", onAction: () => {} } })}>
          Show a toast
        </Button>
      </div>
      <div className="gallery__row">
        <Toast message={{ text: "Archived Japan trip", action: { label: "Undo", onAction: () => {} } }} static />
      </div>
      <Sheet
        open={sheet}
        onClose={() => setSheet(false)}
        title="Rename Space"
        subtitle="Kitchen renovation"
        actions={
          <>
            <Button variant="ghost" onClick={() => setSheet(false)}>
              Cancel
            </Button>
            <Button variant="primary" onClick={() => setSheet(false)}>
              Rename
            </Button>
          </>
        }
      >
        <TextField label="Name" defaultValue="Kitchen renovation" />
      </Sheet>
      <Dialog
        open={dialog}
        onClose={() => setDialog(false)}
        title="Archive Japan trip?"
        actions={
          <>
            <Button variant="ghost" onClick={() => setDialog(false)}>
              Cancel
            </Button>
            <Button variant="primary" onClick={() => setDialog(false)}>
              Archive
            </Button>
          </>
        }
      >
        <p>It leaves Home. You can bring it back from Archived.</p>
      </Dialog>
    </Block>
  );
}

const galleryRoutes: readonly ScreenRoute[] = [
  { id: "home", path: "/", kind: "home", title: () => "Home", render: () => <WindowNote text="Home’s screen (W9) goes here." /> },
  {
    id: "space",
    path: "/space/:spaceId",
    kind: "space",
    title: () => "Kitchen renovation",
    render: () => <WindowNote text="The conversation (W10) goes here." />,
  },
];

function WindowNote(props: { readonly text: string }): ReactNode {
  return <p className="gallery__window-note">{props.text}</p>;
}

function Window(props: {
  readonly id: string;
  readonly title: string;
  readonly path: string;
  readonly snapshot: ServiceSnapshot;
  readonly loaded?: boolean;
  /** The narrowest the window goes. */
  readonly narrow?: boolean;
  readonly sidebarOpen?: boolean;
}): ReactNode {
  const [history] = useState(() => memoryHistory(props.path));
  return (
    <figure className="gallery__window" id={props.id}>
      <figcaption>{props.title}</figcaption>
      <div className={props.narrow ? "gallery__frame gallery__frame--narrow" : "gallery__frame"}>
        <AppShell routes={galleryRoutes} service={idleService} state={{ snapshot: props.snapshot, loaded: props.loaded ?? true }} history={history} os="darwin" sidebarOpen={props.sidebarOpen ?? false} />
      </div>
    </figure>
  );
}

function Windows(): ReactNode {
  const offline = { ...snapshot, connection: { state: "disconnected" as const, reason: "The engine stopped." } };
  const failed = { ...offline, engine: { ...snapshot.engine, state: "failed" as const, reason: "Another app is using port 3774." } };
  return (
    <Block id="windows" title="The window" note="The sidebar, as a rail of pinned Spaces or open with Home and every Space; a Space's floating face and name; and window-wide states.">
      <div className="gallery__windows">
        <Window id="window-home" title="Home, with the sidebar as a rail" path="/" snapshot={snapshot} />
        <Window id="window-sidebar" title="Home, with the sidebar open" path="/" snapshot={snapshot} sidebarOpen />
        <Window id="window-space" title="A Space" path="/space/kitchen" snapshot={snapshot} />
        <Window id="window-narrow" title="A Space in the narrowest window, the sidebar open" path="/space/kitchen" snapshot={snapshot} narrow sidebarOpen />
        <Window id="window-offline" title="Connection lost" path="/space/kitchen" snapshot={offline} />
        <Window id="window-engine" title="Engine failed" path="/" snapshot={failed} />
        <Window id="window-loading" title="Opening" path="/" snapshot={{ ...snapshot, spaces: [] }} loaded={false} />
      </div>
      <p className="gallery__note">{spaces.length} sample Spaces; the sidebar lists the live ones, pinned first.</p>
    </Block>
  );
}
