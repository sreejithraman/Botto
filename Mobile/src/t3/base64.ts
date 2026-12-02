const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

// Workflow files use standard padded base64 on both Desktop and Mobile.
export function encodeBase64(bytes: Uint8Array): string {
  let text = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const first = bytes[i];
    const second = bytes[i + 1] ?? 0;
    const third = bytes[i + 2] ?? 0;
    text += alphabet[first >>> 2] + alphabet[((first & 3) << 4) | (second >>> 4)];
    text += i + 1 < bytes.length ? alphabet[((second & 15) << 2) | (third >>> 6)] : "=";
    text += i + 2 < bytes.length ? alphabet[third & 63] : "=";
  }
  return text;
}

export function decodeBase64(text: string): Uint8Array {
  const digits = text.replace(/\s/gu, "").replace(/=+$/u, "").replace(/-/gu, "+").replace(/_/gu, "/");
  if (digits.length % 4 === 1) throw new TypeError("Invalid base64 length.");
  const bytes = new Uint8Array(Math.floor(digits.length * 6 / 8));
  let buffer = 0;
  let bits = 0;
  let offset = 0;
  for (const digit of digits) {
    const value = alphabet.indexOf(digit);
    if (value === -1) throw new TypeError("Invalid base64 character.");
    buffer = (buffer << 6) | value;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      bytes[offset++] = buffer >>> bits;
    }
  }
  return bytes;
}
