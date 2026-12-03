import { FakeBottoService } from "@botto/core/fake";
import { attachmentUploadFixture } from "./attachmentUploadFixture";

test("the Photos smoke fixture stages only the surviving upload", async () => {
  const service = new FakeBottoService({ waitForAttachmentUpload: attachmentUploadFixture("photos") });
  const spaceId = "thread-lisbon";
  const { selection } = (await service.selectSpace(spaceId))!;
  const data = Uint8Array.of(1);
  const upload = (name: string, signal: AbortSignal) => service.uploadAttachment(
    { spaceId, name, mimeType: "image/png", data }, { origin: { selection }, signal },
  );

  async function cancelPending(name: string) {
    const controller = new AbortController();
    const completed = jest.fn();
    const result = upload(name, controller.signal).then(completed);
    await Promise.resolve();
    await Promise.resolve();
    expect(completed).not.toHaveBeenCalled();
    controller.abort();
    await expect(result).rejects.toThrow("Attachment cancelled.");
    expect(completed).not.toHaveBeenCalled();
  }

  await cancelPending("first.png");
  const survivor = await upload("kept.png", new AbortController().signal);
  await cancelPending("second-batch.png");
  expect(await service.downloadAttachment(survivor)).toMatchObject({ name: "kept.png", data });
});
