import { getDocumentAsync } from "expo-document-picker";
import { File } from "expo-file-system";
import { launchImageLibraryAsync } from "expo-image-picker";
import nativeAttachments from "../../../modules/botto-attachments/BottoAttachments";
import { pickAttachments } from "./attachmentSources";

jest.mock("expo-document-picker", () => ({ getDocumentAsync: jest.fn() }));
jest.mock("expo-image-picker", () => ({
  launchImageLibraryAsync: jest.fn(), UIImagePickerPreferredAssetRepresentationMode: { Compatible: "compatible" },
}));
jest.mock("expo-file-system", () => ({ File: jest.fn() }));
jest.mock("../../../modules/botto-attachments/BottoAttachments", () => ({
  capturePaste: jest.fn(), discardPaste: jest.fn(), copyPastedFile: jest.fn(), discardPastedFile: jest.fn(), thumbnail: jest.fn(),
}));

const scratch = "file:///Caches/629838AB-1BBD-4C13-AC2F-33ACFE7E0E9A";
const bytes = Uint8Array.of(0, 159, 146, 150);
const localFile = {
  name: "picked.png", extension: ".png", uri: scratch, size: bytes.length,
  bytes: jest.fn(async () => bytes), delete: jest.fn(),
};

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(File).mockImplementation(() => localFile as unknown as File);
  jest.mocked(nativeAttachments.thumbnail).mockResolvedValue(null);
});

test("Photos uses only the scoped multi-picker and returns one input per selection", async () => {
  jest.mocked(launchImageLibraryAsync).mockResolvedValueOnce({ canceled: false, assets: [
    { uri: scratch, width: 100, height: 100 },
    { uri: scratch + "-2", width: 200, height: 100, fileName: "another.png", mimeType: "image/png" },
  ] });
  const { inputs } = await pickAttachments("photos", 2);
  expect(launchImageLibraryAsync).toHaveBeenCalledWith(expect.objectContaining({
    mediaTypes: ["images"], allowsMultipleSelection: true, selectionLimit: 2, orderedSelection: true,
  }));
  expect(inputs.map(({ name }) => name)).toEqual(["Photo.png", "another.png"]);
  expect(localFile.bytes).not.toHaveBeenCalled();
});

describe("the hosted smoke's photo fixture", () => {
  const names = ["EXPO_PUBLIC_BOTTO_ATTACHMENT_FIXTURE", "EXPO_PUBLIC_BOTTO_PAIRING_FIXTURE"] as const;
  const original = names.map((name) => process.env[name]);
  afterEach(() => names.forEach((name, i) => {
    if (original[i] === undefined) delete process.env[name]; else process.env[name] = original[i];
  }));

  test("a build with the photos fixture returns two PNGs and never opens the picker", async () => {
    process.env.EXPO_PUBLIC_BOTTO_ATTACHMENT_FIXTURE = "photos";
    process.env.EXPO_PUBLIC_BOTTO_PAIRING_FIXTURE = "1";
    const { inputs } = await pickAttachments("photos", 3);
    expect(launchImageLibraryAsync).not.toHaveBeenCalled();
    expect(inputs.map(({ name, mimeType }) => [name, mimeType])).toEqual([
      ["Photo.png", "image/png"], ["Photo 2.png", "image/png"],
    ]);
    const first = await inputs[0]!.read(1_000_000);
    expect(Array.from(first.data.subarray(0, 8))).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    expect(first).toMatchObject({ name: "Photo.png", mimeType: "image/png" });
  });

  test("the fixture respects the room left in the message", async () => {
    process.env.EXPO_PUBLIC_BOTTO_ATTACHMENT_FIXTURE = "photos";
    process.env.EXPO_PUBLIC_BOTTO_PAIRING_FIXTURE = "1";
    expect((await pickAttachments("photos", 1)).inputs).toHaveLength(1);
  });

  test("the photos fixture without the pairing fixture still opens the system picker", async () => {
    process.env.EXPO_PUBLIC_BOTTO_ATTACHMENT_FIXTURE = "photos";
    delete process.env.EXPO_PUBLIC_BOTTO_PAIRING_FIXTURE;
    jest.mocked(launchImageLibraryAsync).mockResolvedValueOnce({ canceled: true, assets: null });
    await pickAttachments("photos", 2);
    expect(launchImageLibraryAsync).toHaveBeenCalledTimes(1);
  });

  test.each([undefined, "1", "files", ""])("fixture value %p still opens the system picker", async (value) => {
    process.env.EXPO_PUBLIC_BOTTO_PAIRING_FIXTURE = "1";
    if (value === undefined) delete process.env.EXPO_PUBLIC_BOTTO_ATTACHMENT_FIXTURE;
    else process.env.EXPO_PUBLIC_BOTTO_ATTACHMENT_FIXTURE = value;
    jest.mocked(launchImageLibraryAsync).mockResolvedValueOnce({ canceled: true, assets: null });
    const { inputs } = await pickAttachments("photos", 2);
    expect(launchImageLibraryAsync).toHaveBeenCalledTimes(1);
    expect(inputs).toEqual([]);
  });
});

test.each([
  ["payload", "payload"],
  ["archive.unknownkind", "archive.unknownkind"],
  ["a/b\\c.txt", "c.txt"],
  ["CON.txt", "File.txt"],
  [`${"é".repeat(125)}.txt`, `${"é".repeat(98)}.txt`],
])(
  "the copied display name %s never chooses a scratch path", async (name, safeName) => {
    const id = "provider-1";
    const mimeType = "application/octet-stream";
    jest.mocked(nativeAttachments.capturePaste).mockResolvedValueOnce({ files: [{ id, name, mimeType }], text: "Keep this link" });
    jest.mocked(nativeAttachments.copyPastedFile).mockResolvedValueOnce({ uri: scratch, name, mimeType });
    const { inputs, text } = await pickAttachments({ paste: "confirmed-paste" }, 1);
    expect(text).toBe("Keep this link");
    expect(nativeAttachments.capturePaste).toHaveBeenCalledWith("confirmed-paste", 2);
    const file = inputs[0]!;
    expect(file.name).toBe(safeName);
    expect(await file.read(4)).toMatchObject({ data: bytes, name: safeName, mimeType });
    expect(nativeAttachments.copyPastedFile).toHaveBeenCalledWith(id, 4);
    expect(jest.mocked(File).mock.calls).toEqual([[scratch]]);
    expect(localFile.delete).toHaveBeenCalledTimes(1);
    file.discard();
    expect(nativeAttachments.discardPastedFile).toHaveBeenCalledWith(id);
  });

test.each([
  ["the app container", "file:///private/var/mobile/Containers/Data/Application/Botto/Library/notes.txt"],
  ["an app group", "file:///private/var/mobile/Containers/Shared/AppGroup/Botto/notes.txt"],
  ["a symlink into the app container", "file:///Downloads/link.txt"],
  ["a parent traversal into the app container", "file:///Downloads/../Containers/Data/Application/Botto/notes.txt"],
])("a native rejection for %s never exposes file bytes to the composer", async (_location, url) => {
  const mimeType = "text/plain";
  const message = "Couldn’t read what you pasted. Try copying it again.";
  jest.mocked(nativeAttachments.capturePaste).mockResolvedValueOnce({ files: [{ id: url, name: "notes.txt", mimeType }] });
  jest.mocked(nativeAttachments.copyPastedFile).mockRejectedValueOnce(new Error(message));

  const { inputs: [input] } = await pickAttachments({ paste: "confirmed-paste" }, 1);
  await expect(input!.read(4)).rejects.toThrow(message);
  expect(nativeAttachments.copyPastedFile).toHaveBeenCalledWith(url, 4);
  expect(File).not.toHaveBeenCalled();
  expect(nativeAttachments.thumbnail).not.toHaveBeenCalled();
});

test("choosing a file reads an owned copy only after its size fits", async () => {
  jest.mocked(getDocumentAsync).mockResolvedValueOnce({ canceled: false, assets: [{
    uri: scratch, name: "notes.txt", size: bytes.length, lastModified: 0, mimeType: "text/plain",
  }] });
  const { inputs } = await pickAttachments("files", 2);
  expect(getDocumentAsync).toHaveBeenCalledWith({ multiple: true, copyToCacheDirectory: true });
  const file = inputs[0]!;
  await expect(file.read(3)).rejects.toThrow("That’s more than one message can carry.");
  expect(localFile.bytes).not.toHaveBeenCalled();
  file.discard();
  expect(localFile.delete).toHaveBeenCalledTimes(1);
});


test("choosing a valid text file keeps a bounded preview without altering the upload bytes", async () => {
  const text = "a".repeat(4095);
  const data = Uint8Array.from([...Array<number>(4095).fill(97), 195, 169, 98]);
  jest.mocked(File).mockReturnValueOnce({
    ...localFile, size: data.byteLength, bytes: async () => data,
  } as unknown as File);
  jest.mocked(getDocumentAsync).mockResolvedValueOnce({ canceled: false, assets: [{
    uri: scratch, name: "notes.txt", size: data.byteLength, lastModified: 0, mimeType: "text/plain",
  }] });
  const { inputs: [file] } = await pickAttachments("files", 1);
  const payload = await file!.read(data.byteLength);
  expect(payload.data).toBe(data);
  expect(payload.excerpt).toBe(text);
});
