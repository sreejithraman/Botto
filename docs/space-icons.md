# Space icons

A Space shows Pip's drawing, a chosen glyph or its first letter. Main shows
the bot's face. The shared T3 service draws icons with a
[one-off model call](../GLOSSARY.md).

## The one-off model call

[oneOffModelCall.ts](../packages/core/src/contract/oneOffModelCall.ts) defines the
TypeScript request, decoder, failure codes and execution interface. A request
carries a purpose, prompt, JSON schema and local decoder. The model and timeout
are optional. A call resolves to the decoded value or throws
`OneOffModelCallError` with `timeout`, `refused`, `malformed` or
`providerUnavailable`.

The shared T3 service binds the connection, project, parent Space and model for
[`T3OneOffModelCalls`](../packages/core/src/t3/oneOffModelCall.ts), using the
client's platform for UUIDs. Desktop supplies a Node platform. The Expo client
can use the same service through `@botto/core/t3`.

### Temporary T3 side chats

The adapter forks a fresh side chat and checks that it belongs to the expected
project and parent. Its title carries a marker with its thread ID and expiry.
The adapter sends the prompt and schema with plan mode and approval-required,
declines pending approvals, and decodes the reply or the run's completed
proposed-plan item.

At most two calls run at once. After each call, including a timeout, the
adapter checks the marked child for cleanup. The startup sweep checks expired
marked children from the same project and skips live calls. Empty children
are deleted with T3's `onlyIfUnused` condition. For a used child, the adapter
checks ownership of the prompt and all replies immediately before deletion.
It leaves chats containing another user's message in place and logs that
once per process. A human send between the final transcript read and deletion
can still be lost until the prompt API or a host-side conditional delete
replaces this route.

T3 keeps side chats out of its thread lists. The parent can show the child
in Thread details while the call runs. Deletion leaves a host tombstone.
When Botto archives or restores the Space during cleanup, the pinned engine
can reject the change because its child list still includes the deleted chat.
The shared service retries the change once after that explicit child rejection.

## Replace the adapter when T3 offers a prompt API

1. In [the adapter](../packages/core/src/t3/oneOffModelCall.ts), send the selected
   model, prompt and schema to the supported API. Keep the local decoder,
   purpose and timeout checks, two-call cap and typed failure mapping. Replace
   the side-chat capability check with the prompt API's capability check.
2. Remove the fork, lineage check, mode changes, approval decline, reply
   polling and plan-item fallback. Remove the cleanup marker, lease, sweep and
   transcript ownership code. Remove the parent thread from the adapter context
   if the prompt API only needs the model.
3. In [engineService.ts](../packages/core/src/t3/engineService.ts), remove the
   sweep on connect, `Session.iconSweep` and its teardown. Narrow the
   injected adapter to the one-off call interface. Remove the
   `changeArchiveWithOneOffCleanup` function and its call around the archive and restore dispatch.
4. Update [the adapter tests](../packages/core/src/t3/oneOffModelCall.test.ts)
   and [the pinned-engine test](../packages/core/tests/engine/oneOffModelCall.live.ts)
   for the new API. Keep decoding, malformed reply, unavailability, timeout,
   admission and icon-flow coverage. Remove the cleanup, lineage, plan-item and
   approval cases specific to side chats. Update the scripted provider fixture
   and remove `sweep` from the service test fakes.

Keep `spaceShellVisibility` and `approvalKinds` in
[projection.ts](../packages/core/src/domain/projection.ts). They also handle existing
unlisted threads and approval notifications. App-owned subagents remain
openable for approvals.

Keep the icon prompt, sanitizer, saved icon format and picker. A glyph or
letter choice in `<id>.json` wins over the first drawing in `<id>.auto.json`.
Redraw checks that the saved choice still matches before writing. T3's file
write has no precondition, so simultaneous edits by two clients can still
resolve last-write-wins.

Run these checks from the repository root:

```sh
npm run typecheck -w botto-desktop
npm run test -w @botto/core -- src/t3/oneOffModelCall.test.ts src/domain/projection.test.ts
npm exec -w botto-desktop -- vitest run src/core/engineService.test.ts
npm run check:live -w botto-desktop -- oneOffModelCall.live.ts
rg -n 'Botto one-off|iconSweep|changeArchiveWithOneOffCleanup' Desktop/src Desktop/tests packages/core/src packages/core/tests
```

The search should find no remaining one-off cleanup code. Test the built
picker against the pinned engine. Record credentialed model behavior separately.
