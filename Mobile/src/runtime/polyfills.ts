import { getRandomValues, randomUUID } from "expo-crypto";

if (!globalThis.crypto) {
  Object.defineProperty(globalThis, "crypto", {
    configurable: true,
    writable: true,
    value: {},
  });
}

globalThis.crypto.getRandomValues ??= getRandomValues as typeof crypto.getRandomValues;
globalThis.crypto.randomUUID ??= randomUUID as typeof crypto.randomUUID;

Promise.withResolvers ??= function withResolvers<T>(): PromiseWithResolvers<T> {
  let resolve!: PromiseWithResolvers<T>["resolve"];
  let reject!: PromiseWithResolvers<T>["reject"];
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
};
