/**
 * What the app tells the shell from outside the window's content: the app
 * menu's New Space, or `asked`, that the person asked for something else (a
 * menu command, or pairing opening), which a Space still being made then
 * leaves alone.
 */
export type ShellCommand = "new-space" | "asked";

export interface ShellCommands {
  /** Hears each command; returns a function that stops hearing. */
  listen(listener: (command: ShellCommand) => void): () => void;
}

/**
 * A line from the app to the shell. A New Space sent before the shell listens
 * waits for it, so one that opened the window isn't lost, unless something
 * else is asked for first.
 */
export function shellCommands(): ShellCommands & { send(command: ShellCommand): void } {
  const listeners = new Set<(command: ShellCommand) => void>();
  let waiting: ShellCommand | undefined;
  return {
    send(command) {
      if (listeners.size === 0) waiting = command === "new-space" ? command : undefined;
      for (const listener of listeners) listener(command);
    },
    listen(listener) {
      listeners.add(listener);
      if (waiting) {
        const command = waiting;
        waiting = undefined;
        listener(command);
      }
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
