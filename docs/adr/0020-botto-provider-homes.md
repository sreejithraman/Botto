---
status: accepted
---

# Botto's own Claude and Codex homes

Botto's engine used to run Claude and Codex with the person's own homes,
`~/.claude` and `~/.codex`. Every bot thread was therefore saved in those
homes, and showed up in Claude Code, the Claude app and the Codex app beside
the person's own work. Bot threads also picked up the person's own Claude and
Codex setup: their skills, MCP servers and global instructions.

## Decision

Botto Desktop runs the engine with its own **provider homes**, one each for
Claude and Codex, kept in the engine data folder:
`~/.botto/t3-server/providers/claude` and `~/.botto/t3-server/providers/codex`.

- **Applied through the engine's environment.** The supervisor sets
  `CLAUDE_CONFIG_DIR` and `CODEX_HOME` each time it starts `t3 serve`.
  T3 already uses these variables when a provider instance has no `homePath`
  of its own. Botto writes nothing to T3's settings, so:
  - an engine restart or an existing install picks the homes up with no saved
    state to repair;
  - someone who wants a different home sets `homePath` for that provider in
    T3's settings, which wins;
  - the retired SwiftUI Mac app, which shares the engine data folder, still
    runs with the person's own homes.
- **Kept with the engine data.** A side-by-side engine
  (`BOTTO_DESKTOP_ENGINE_DATA`) gets its own homes automatically, so checks
  never touch the real ones.
- **Nothing inherited.** The homes start empty: none of the person's own
  Claude or Codex skills, MCP servers, settings or global instructions apply
  to a bot. A bot's own instructions and skills live in its workspace, which
  Claude and Codex still read.
- **One sign-in per home.** Claude stores its sign-in per config folder: on
  macOS, in a Keychain item named for the exact `CLAUDE_CONFIG_DIR` path.
  Codex reads its sign-in from `CODEX_HOME`. Botto never copies sign-ins
  between homes. Claude and Codex rotate their OAuth refresh tokens, so two
  homes holding one token could sign the person out of their own Claude Code
  or Codex. A provider card's sign-in command names Botto's home, for example
  `CLAUDE_CONFIG_DIR=… claude auth login`. The host reports that home on each
  `ProviderStatus`: Codex's shadow home when one is set (its sign-in lives
  there), else the instance's `homePath` or its own variable, else Botto's.
  When the settings choose a home Botto can't name (a hidden variable, a
  relative path, or managed Codex), the status says `homeUnknown` and the
  guide offers no Terminal command, since a plain one would sign in to the
  wrong home.
- **Earlier bot threads keep their sessions.** T3 resumes a provider session
  by its ID inside the provider's home. Without the session file there,
  Claude's first reply in an old thread fails and asks for the message again,
  and Codex can't continue the thread natively. Before the engine starts,
  Botto copies a bot's earlier sessions into its own homes. The bot
  workspaces are every folder in `~/.botto/bots` (a link to a folder counts)
  and the workspace the saved pairing opens, wherever it is:
  - Claude: each transcript in a bot workspace's `projects/` folder whose
    `cwd` is that workspace and whose name is a plain session ID, with its own
    folder (subagents, tool results) and its task list. The folder's memory is copied only when every
    transcript in it is known to be the bot's. Claude can give two paths one
    folder name, so the folder name alone isn't proof.
  - Codex: each rollout, active (`sessions/`) or archived
    (`archived_sessions/`), plain or zstd-compressed, whose `session_meta`
    working directory is in a bot workspace.

  A workspace reached through a link is looked for under its real path too,
  since that is the path a provider records. The copy reads the person's
  homes and never changes them, and never follows a link inside the folders
  it reads; a `projects/` or `sessions/` folder the person moved behind a link
  is still read, and only transcripts and rollouts are taken from it. Each
  file is copied under a temporary name, checked against its source, made
  readable only by this user, and only then linked into place.
  It never replaces a file already in Botto's homes, and an interrupted copy
  never leaves a partial session under its real name. A home whose copy had
  any problem, including a file it couldn't read, tries again at the next
  start, and so does one whose session folder sits behind a link (anywhere on
  its path) that leads nowhere yet, such as a volume that isn't mounted. A
  marker file lists the source home and its session folders, with links
  resolved, and the workspaces
  whose copy from it finished cleanly; those aren't copied again, and a
  workspace Botto learns of later, or a different source home, still is.
- **The engine starts regardless.** If a home can't be made or the copy
  fails, the server log says so and the engine starts anyway, so paired
  phones keep reaching it. A provider never falls back to the person's own
  home.
- **Codex's state database stays in Botto's home.** The engine doesn't get
  an inherited `CODEX_SQLITE_HOME`, which would point Codex back at the
  person's own database.

## Consequences

- New bot threads no longer appear in Claude or Codex. Threads from before
  this change still appear there, because their originals stay where they
  were. Only the copies carry on in Botto's homes.
- After updating, someone who used Botto with their own sign-in signs in once
  more, to Botto's homes. Until they do, the bot shows the provider guide
  rather than answering.
- If the SwiftUI Mac app continues a thread after Desktop has, the two homes
  hold different copies of that thread's session. T3 keeps the conversation
  itself, so the thread stays readable and can continue.
- Codex set up through T3's own ChatGPT sign-in (`setupMode: managed`) follows
  T3's rules for its home, not Botto's variables, and signs in through T3. A
  person can turn that on in T3's settings; Botto doesn't offer it. For that
  instance, the provider guide offers no Terminal sign-in.
