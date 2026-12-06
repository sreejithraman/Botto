import { attachmentUploadIssue } from "@botto/core/contract";
import type { AttachmentInput } from "./attachmentSources";

// The hosted iPhone smoke builds with EXPO_PUBLIC_BOTTO_ATTACHMENT_FIXTURE=photos and
// picks these two images without opening the system picker. After a tap, Maestro's
// iOS driver waits 3 seconds for a static screen and then fetches the view
// hierarchy, which asks the remote photo picker while it is tearing down. That
// request wedged hosted runs, and no flow command can skip it.
// Like the upload fixture, it also needs the pairing fixture, so it only exists in smoke builds.
export const photoFixtureEnabled = () => process.env.EXPO_PUBLIC_BOTTO_ATTACHMENT_FIXTURE === "photos" &&
  process.env.EXPO_PUBLIC_BOTTO_PAIRING_FIXTURE === "1";

const fixtures = [
  { name: "Photo.png", hex: "89504e470d0a1a0a0000000d4948445200000040000000400802000000250be6890000004f4944415478daedcf410900000804b00b651a6b59d808be85c10a2cd5f35a04040404040404040404040404040404040404040404040404040404040404040404040404040404040404040404042e0bc9bb110f36522ac40000000049454e44ae426082" },
  { name: "Photo 2.png", hex: "89504e470d0a1a0a0000000d4948445200000040000000400802000000250be6890000004f4944415478daedcf410900000804b0cb6424331ad008be85c10a2cd3f55a04040404040404040404040404040404040404040404040404040404040404040404040404042e0b4cdb812db60d7a450000000049454e44ae426082" },
] as const;

export function photoFixtureInputs(room: number): AttachmentInput[] {
  return fixtures.slice(0, room).map(({ name, hex }) => {
    const data = Uint8Array.from(hex.match(/../g)!, (byte) => parseInt(byte, 16));
    return {
      name, mimeType: "image/png",
      read: async () => {
        const issue = attachmentUploadIssue(name, "image/png", data.byteLength);
        if (issue) throw new Error(issue);
        return { data: data.slice(), name, mimeType: "image/png" };
      },
      discard: () => {},
    };
  });
}
