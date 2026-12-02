jest.mock("expo-crypto", () => {
  const { webcrypto } = require("node:crypto");
  return {
    getRandomValues: webcrypto.getRandomValues.bind(webcrypto),
    randomUUID: webcrypto.randomUUID.bind(webcrypto),
  };
});

test("supplies random bytes, a UUID and externally resolvable promises when absent", async () => {
  const crypto = Object.getOwnPropertyDescriptor(globalThis, "crypto");
  const withResolvers = Object.getOwnPropertyDescriptor(Promise, "withResolvers");
  try {
    Reflect.deleteProperty(globalThis, "crypto");
    Reflect.deleteProperty(Promise, "withResolvers");
    jest.isolateModules(() => require("../src/runtime/polyfills"));

    const bytes = new Uint8Array(32);
    expect(globalThis.crypto.getRandomValues(bytes)).toBe(bytes);
    expect(bytes.some((byte) => byte !== 0)).toBe(true);
    expect(globalThis.crypto.randomUUID()).toMatch(
      /^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/,
    );

    const { promise, resolve } = Promise.withResolvers<string>();
    resolve("ready");
    await expect(promise).resolves.toBe("ready");
  } finally {
    Reflect.deleteProperty(globalThis, "crypto");
    Reflect.deleteProperty(Promise, "withResolvers");
    if (crypto) Object.defineProperty(globalThis, "crypto", crypto);
    if (withResolvers) Object.defineProperty(Promise, "withResolvers", withResolvers);
  }
});
