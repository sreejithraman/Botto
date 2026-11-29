/**
 * Where the shell keeps its path. The app uses the URL hash, so the window's
 * back and forward work; the gallery uses memory, so it can show any place.
 */
export interface ShellHistory {
  path(): string;
  push(path: string): void;
  replace(path: string): void;
  back(): void;
  forward(): void;
  /** Calls `listener` after every change. Returns a function that stops it. */
  subscribe(listener: () => void): () => void;
}

export function hashHistory(): ShellHistory {
  const listeners = new Set<() => void>();
  const notify = () => listeners.forEach((listener) => listener());
  window.addEventListener("hashchange", notify);
  return {
    path: () => window.location.hash.replace(/^#/u, "") || "/",
    push: (path) => {
      if (window.location.hash !== `#${path}`) window.location.hash = path;
    },
    replace: (path) => {
      window.history.replaceState(window.history.state, "", `#${path}`);
      notify();
    },
    back: () => window.history.back(),
    forward: () => window.history.forward(),
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

export function memoryHistory(initial = "/"): ShellHistory {
  const entries = [initial];
  let index = 0;
  const listeners = new Set<() => void>();
  const notify = () => listeners.forEach((listener) => listener());
  return {
    path: () => entries[index] ?? "/",
    push: (path) => {
      if (entries[index] === path) return;
      entries.splice(index + 1, entries.length, path);
      index = entries.length - 1;
      notify();
    },
    replace: (path) => {
      entries[index] = path;
      notify();
    },
    back: () => {
      if (index > 0) {
        index -= 1;
        notify();
      }
    },
    forward: () => {
      if (index < entries.length - 1) {
        index += 1;
        notify();
      }
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
