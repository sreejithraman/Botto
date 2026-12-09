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
  `ProviderStatus`, from T3's settings as each check reads them: Codex's
  shadow home when one is set (its sign-in lives there), else the instance's
  `homePath`, spelled as T3 resolves it, or its own variable; else Botto's.
  When Botto can't name the home, the status says `homeUnknown` and the guide
  offers no Terminal command, since a plain one would sign in to the wrong
  home. That covers a provider T3 signs in itself (managed Codex), a hidden
  variable, a path only the engine can resolve, and a check that couldn't
  read T3's current settings within a few seconds.
- **Earlier bot threads start a new native session.** T3 resumes a
  provider session by its ID inside the provider's home, and a bot thread's
  earlier sessions stay in the person's own homes, untouched; Botto doesn't
  copy or move them. Botto Desktop isn't released yet, so a clean break is
  preferred over a migration. In Botto's home, the first message in an
  earlier Claude thread fails with T3's "Send the message again to continue
  in a new Claude session with this thread's history", and sending it again
  does that. An earlier Codex thread can't resume its old native session
  there either. T3 keeps every thread's conversation, so each stays readable.
- **The engine starts regardless.** If a home can't be made, the server log
  says so and the engine starts anyway, so paired
  phones keep reaching it. A provider never falls back to the person's own
  home.
- **Codex's state database stays in Botto's home.** The engine doesn't get
  an inherited `CODEX_SQLITE_HOME`, which would point Codex back at the
  person's own database.

## Consequences

- New bot threads no longer appear in Claude or Codex. Sessions from before
  this change still appear there, because they stay where they were; their
  threads carry on in Botto's homes in new native sessions.
- After updating, someone who used Botto with their own sign-in signs in once
  more, to Botto's homes. Until they do, the bot shows the provider guide
  rather than answering.
- The SwiftUI Mac app keeps using the person's own homes, so a thread
  continued in both apps has a native session in each home. T3 keeps the
  conversation itself, so the thread stays readable and can continue.
- Codex set up through T3's own ChatGPT sign-in (`setupMode: managed`) follows
  T3's rules for its home, not Botto's variables, and signs in through T3. A
  person can turn that on in T3's settings; Botto doesn't offer it. For that
  instance, the provider guide offers no Terminal sign-in.
