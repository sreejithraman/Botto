/** What the app can ask of the shell from outside the window's content, such as the app menu's New Space. */
export type ShellCommand = "new-space";

export interface ShellCommands {
  /** Hears each command; returns a function that stops hearing. */
  listen(listener: (command: ShellCommand) => void): () => void;
}

/**
 * A line from the app to the shell. A command sent before the shell listens
 * waits for it, so one that opened the window isn't lost.
 */
export function shellCommands(): ShellCommands & { send(command: ShellCommand): void } {
  const listeners = new Set<(command: ShellCommand) => void>();
  let waiting: ShellCommand | undefined;
  return {
    send(command) {
      if (listeners.size === 0) waiting = command;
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
