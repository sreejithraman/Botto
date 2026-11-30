/**
 * The find-or-start field: "What are we getting into?". Typing finds Spaces,
 * by name or by what was last said there, and the files the bot made. Return
 * on a name no Space has starts a Space with it; Return on a Space's own name
 * opens that Space. Arrow keys move through the results; Escape clears.
 *
 * It holds no service: the place that mounts it (the sidebar, W26) passes the
 * Spaces and what each choice does, for example:
 *
 *   <FindOrStart
 *     spaces={snapshot.spaces}
 *     botName={botName}
 *     listFiles={() => service.listOutputs()}
 *     createSpace={(title) => service.createSpace({ title })}
 *     openSpace={(id) => go(spacePlace(id))}
 *     openFile={async (file) => { ...service.downloadOutput, then window.botto.openPreview... }}
 *   />
 */
import { type MouseEvent, type ReactNode, type Ref, useId, useRef, useState } from "react";

import type { OutputFile, Space } from "../../contract/model.ts";
import { displayTitle, fold, search } from "../../core/shelf.ts";
import { Icon } from "../icons.tsx";
import { IconButton } from "./Button.tsx";
import { cx } from "./cx.ts";
import { Kbd } from "./Marks.tsx";

export interface FindOrStartProps {
  /** Every Space, archived ones included; archived hits say so. */
  readonly spaces: readonly Space[];
  /** The bot's name, for "A new Space with Pip". */
  readonly botName: string;
  /** The bot's files. Called once, the first time someone searches. */
  readonly listFiles: () => Promise<readonly OutputFile[]>;
  /** Starts a Space with this name; the field then opens it. */
  readonly createSpace: (title: string) => Promise<Space>;
  readonly openSpace: (spaceId: string) => void;
  /** Opens a file, in its isolated preview. A rejection is shown under the field. */
  readonly openFile: (file: OutputFile) => Promise<void>;
  /** `large` is the composer-sized field; `compact` fits a sidebar's head. */
  readonly size?: "large" | "compact";
  readonly fieldRef?: Ref<HTMLInputElement>;
  readonly className?: string;
}

type Option =
  | { readonly kind: "start"; readonly key: string; readonly title: string }
  | { readonly kind: "space"; readonly key: string; readonly space: Space }
  | { readonly kind: "file"; readonly key: string; readonly file: OutputFile };

export function FindOrStart(props: FindOrStartProps): ReactNode {
  const { spaces, botName, listFiles, createSpace, openSpace, openFile, size = "large", fieldRef, className } = props;
  const id = useId();
  const [text, setText] = useState("");
  // A result picked with the arrow keys, by its key, for the query it was picked in.
  const [picked, setPicked] = useState<{ readonly query: string; readonly key: string }>();
  const [focused, setFocused] = useState(false);
  const [files, setFiles] = useState<readonly OutputFile[]>();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string>();
  const loadingFiles = useRef(false);

  // The bot's files, read again each time the field takes focus; the last list stays meanwhile.
  const loadFiles = () => {
    if (loadingFiles.current) return;
    loadingFiles.current = true;
    listFiles()
      .then(setFiles, () => {})
      .finally(() => {
        loadingFiles.current = false;
      });
  };

  const query = text.trim();
  const found = search(query, spaces, files ?? []);
  const exact = spaces.find((space) => !space.isArchived && fold(displayTitle(space)) === fold(query));
  const options: Option[] = query
    ? [
        ...(exact ? [] : [{ kind: "start", key: "start", title: query } as const]),
        ...found.spaces.map((space): Option => ({ kind: "space", key: `space-${space.id}`, space })),
        ...found.files.map((file): Option => ({ kind: "file", key: `file-${file.relativePath}`, file })),
      ]
    : [];
  // Return starts a new name, or opens the Space with exactly that name.
  const preferred = exact ? `space-${exact.id}` : options[0]?.key;
  const activeKey = picked?.query === query ? picked.key : preferred;
  const current = options.find((option) => option.key === activeKey) ?? options.find((option) => option.key === preferred);
  // DOM IDs by position: a file's path can hold spaces, which an ID can't.
  const optionId = (option: Option) => `${id}-option-${options.indexOf(option)}`;

  const choose = async (option: Option | undefined) => {
    if (!option || busy) return;
    setProblem(undefined);
    if (option.kind === "space") {
      setText("");
      setPicked(undefined);
      openSpace(option.space.id);
      return;
    }
    setBusy(true);
    try {
      if (option.kind === "start") {
        const created = await createSpace(option.title);
        setText("");
        setPicked(undefined);
        openSpace(created.id);
      } else {
        await openFile(option.file);
      }
    } catch (error) {
      const reason = error instanceof Error && error.message ? error.message : "Something went wrong.";
      const unsure = (error as { code?: string } | null)?.code === "uncertain";
      setProblem(
        option.kind === "file"
          ? `${option.file.name} didn’t open. ${reason}`
          : unsure
            ? // Never started again for the person (ADR 0005).
              `${option.title} may have started. Check your Spaces before starting it again.`
            : `${option.title} didn’t start. ${reason}`,
      );
    } finally {
      setBusy(false);
    }
  };

  const hint = !current
    ? undefined
    : current.kind === "start"
      ? "to start"
      : `to open ${current.kind === "space" ? displayTitle(current.space) : current.file.name}`;
  const spaceOptions = options.filter((option) => option.kind === "space");
  const fileOptions = options.filter((option) => option.kind === "file");

  const row = (option: Option): ReactNode => {
    const selected = option === current;
    const common = {
      id: optionId(option),
      role: "option",
      "aria-selected": selected,
      className: cx("b-find__option", selected && "is-active"),
      // A pointer picks without taking focus from the field.
      onMouseDown: (event: MouseEvent) => event.preventDefault(),
      onClick: () => void choose(option),
    } as const;
    switch (option.kind) {
      case "start":
        return (
          <div key={option.key} {...common}>
            <span className="b-find__lead b-find__lead--start" aria-hidden="true">
              <Icon name="plus" size={14} />
            </span>
            <span className="b-find__text">
              <b>Start “{option.title}”</b>
              <span>A new Space with {botName}</span>
            </span>
          </div>
        );
      case "space":
        return (
          <div key={option.key} {...common}>
            <span className="b-find__lead" aria-hidden="true">
              <Icon name="grid" size={14} />
            </span>
            <span className="b-find__text">
              <b>{displayTitle(option.space)}</b>
              <span>{option.space.preview || "Nothing here yet."}</span>
            </span>
            {(option.space.isMain || option.space.isArchived) && (
              <span className="b-find__note">{option.space.isMain ? "Main Space" : "Archived"}</span>
            )}
          </div>
        );
      case "file":
        return (
          <div key={option.key} {...common}>
            <span className="b-find__lead" aria-hidden="true">
              <Icon name="file" size={14} />
            </span>
            <span className="b-find__text">
              <b>{option.file.name}</b>
              <span>{option.file.relativePath}</span>
            </span>
          </div>
        );
    }
  };

  const listId = `${id}-results`;
  const hintId = `${id}-hint`;
  const expanded = focused && options.length > 0;
  const field = (
    <input
      ref={fieldRef}
      className={size === "large" ? "b-composer__field b-find__field" : "b-search__input"}
      role="combobox"
      aria-label="Find or start a Space"
      aria-describedby={hintId}
      aria-expanded={expanded}
      aria-controls={listId}
      aria-autocomplete="list"
      aria-activedescendant={expanded && current ? optionId(current) : undefined}
      placeholder={size === "large" ? "What are we getting into?" : "Find or start a Space"}
      autoComplete="off"
      spellCheck={false}
      value={text}
      onFocus={() => {
        setFocused(true);
        loadFiles();
      }}
      // The results close when focus leaves; a pointer pick keeps focus (see `row`).
      onBlur={() => setFocused(false)}
      onChange={(event) => {
        setText(event.target.value);
        setPicked(undefined);
        setProblem(undefined);
      }}
      onKeyDown={(event) => {
        if (event.key === "ArrowDown" || event.key === "ArrowUp") {
          if (!expanded || !current) return;
          event.preventDefault();
          const by = event.key === "ArrowDown" ? 1 : -1;
          const at = options.indexOf(current);
          const next = options[(at + by + options.length) % options.length];
          if (next) setPicked({ query, key: next.key });
        } else if (event.key === "Enter" && !event.nativeEvent.isComposing) {
          event.preventDefault();
          void choose(current);
        } else if (event.key === "Escape" && text) {
          event.preventDefault();
          event.stopPropagation();
          setText("");
          setPicked(undefined);
        }
      }}
    />
  );
  const hintText = hint ? (
    <>
      <Kbd>↵</Kbd> {hint}
    </>
  ) : (
    "Type to find a Space or file, or name a new Space"
  );

  return (
    <div className={cx("b-find", `b-find--${size}`, className)}>
      {size === "large" ? (
        <div className="b-composer b-composer--large">
          {field}
          <div className="b-composer__row b-find__row">
            <span id={hintId} className="b-find__hint">
              {hintText}
            </span>
            <span className="b-composer__spacer" />
            <IconButton
              icon="arrowUp"
              label={current?.kind === "start" ? "Start Space" : "Open"}
              variant="action"
              busy={busy}
              disabled={!current}
              tabIndex={-1}
              onClick={() => void choose(current)}
            />
          </div>
        </div>
      ) : (
        <div className="b-search">
          <Icon name="search" size={15} />
          {field}
          <span id={hintId} className="b-visually-hidden">
            {hintText}
          </span>
        </div>
      )}
      {problem && (
        <p className="b-find__problem" role="alert">
          {problem}
        </p>
      )}
      {expanded && (
        <div className="b-find__results">
          <div id={listId} role="listbox" aria-label="Spaces and files">
            {options[0]?.kind === "start" && row(options[0])}
            {spaceOptions.length > 0 && (
              <div role="group" aria-labelledby={`${id}-spaces`}>
                <div id={`${id}-spaces`} role="presentation" className="b-find__group">
                  Spaces
                </div>
                {spaceOptions.map(row)}
              </div>
            )}
            {fileOptions.length > 0 && (
              <div role="group" aria-labelledby={`${id}-files`}>
                <div id={`${id}-files`} role="presentation" className="b-find__group">
                  Files
                </div>
                {fileOptions.map(row)}
              </div>
            )}
          </div>
        </div>
      )}
      <p className="b-visually-hidden" role="status">
        {query ? matches(spaceOptions.length, fileOptions.length) : ""}
      </p>
    </div>
  );
}


function matches(spaces: number, files: number): string {
  if (spaces === 0 && files === 0) return "No Spaces or files match. Return starts a new Space.";
  const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
  return `${count(spaces, "Space", "Spaces")} and ${count(files, "file", "files")} match.`;
}
