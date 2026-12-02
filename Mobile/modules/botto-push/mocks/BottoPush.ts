export function loadPairings() {
  return "[]";
}

export function savePairings() {}

export function retireLegacyPairing() {}

export function parseInvitation(): never {
  throw new Error("Mock BottoPush has no notification invitation");
}

export function registrationTarget(token: string) {
  return JSON.stringify({ token, bundleID: "com.sree.botto", environment: "sandbox" });
}

export async function sendRegistration(): Promise<never> {
  throw new Error("Mock BottoPush has no notification bridge");
}

export function decryptNotification() {
  return null;
}
