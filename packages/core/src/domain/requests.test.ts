// Mirrors BottoCore's `RequestChoice.allowsFutureActions` and
// `PendingRequest.hasSameWireRevision` (Sources/BottoCore/Domain.swift).
import { describe, expect, test } from "vitest";

import type { PendingRequest } from "../contract/model.ts";
import { allowsFutureActions, hasSameWireRevision } from "./requests.ts";

describe("allowsFutureActions", () => {
  test("finds “always” in the ID or the label, in any case", () => {
    expect(allowsFutureActions({ id: "acceptForSession", label: "Always allow" })).toBe(true);
    expect(allowsFutureActions({ id: "ALWAYS", label: "Yes" })).toBe(true);
    expect(allowsFutureActions({ id: "allow-always", label: "Allow" })).toBe(true);
    expect(allowsFutureActions({ id: "accept", label: "Allow, ALWAYS for this folder" })).toBe(true);
  });

  test("matches on the label alone", () => {
    expect(allowsFutureActions({ id: "acceptForSession", label: "Always allow this session" })).toBe(true);
  });

  test("leaves one-time choices alone", () => {
    expect(allowsFutureActions({ id: "accept", label: "Allow" })).toBe(false);
    expect(allowsFutureActions({ id: "decline", label: "Decline" })).toBe(false);
    expect(allowsFutureActions({ id: "once", label: "Allow once" })).toBe(false);
  });
});

describe("hasSameWireRevision", () => {
  const request: PendingRequest = {
    id: "request-1",
    kind: "approval",
    title: "Run a command",
    detail: "npm test",
    choices: [
      { id: "accept", label: "Allow" },
      { id: "acceptForSession", label: "Always allow" },
    ],
  };

  test("holds for the same request word for word", () => {
    expect(hasSameWireRevision(request, { ...request, choices: request.choices.map((choice) => ({ ...choice })) })).toBe(true);
  });

  test("fails when anything the person read changed", () => {
    const changes: readonly Partial<PendingRequest>[] = [
      { id: "request-2" },
      { kind: "question" },
      { title: "Run another command" },
      { detail: "rm -rf build" },
      { choices: request.choices.slice(0, 1) },
      { choices: [...request.choices].reverse() },
      { choices: [request.choices[0]!, { id: "acceptForSession", label: "Always allow in every folder" }] },
      { choices: [request.choices[0]!, { id: "acceptAlways", label: "Always allow" }] },
    ];
    for (const change of changes) expect(hasSameWireRevision(request, { ...request, ...change }), JSON.stringify(change)).toBe(false);
  });

  test("compares text exactly, as bytes, without Unicode normalization", () => {
    const composed = { ...request, detail: "café" };
    const decomposed = { ...request, detail: "café" };
    expect(hasSameWireRevision(composed, decomposed)).toBe(false);
    expect(hasSameWireRevision(composed, { ...composed })).toBe(true);
  });

  test("a change in how a question can be answered is a new revision", () => {
    const question = { ...request, kind: "question" } as const;
    expect(hasSameWireRevision(question, { ...question, allowsTextAnswer: false })).toBe(true);
    expect(hasSameWireRevision(question, { ...question, allowsTextAnswer: true })).toBe(false);
  });

  test("a group is revised when the question order or an individual control changes", () => {
    const color = {
      id: "color", prompt: "Which color?", allowsTextAnswer: false, multiSelect: false, required: true,
      choices: [{ id: "green", label: "Green" }],
    };
    const note = { id: "note", prompt: "Anything else?", allowsTextAnswer: true, multiSelect: false, required: false, choices: [] };
    const group: PendingRequest = { ...request, kind: "question", choices: [], questions: [color, note] };
    expect(hasSameWireRevision(group, { ...group, questions: [{ ...color }, { ...note }] })).toBe(true);
    for (const questions of [
      [note, color],
      [{ ...color, multiSelect: true }, note],
      [{ ...color, choices: [{ id: "green", label: "Dark green" }] }, note],
      [color, { ...note, required: true }],
      [color, { ...note, allowsTextAnswer: false }],
    ]) {
      expect(hasSameWireRevision(group, { ...group, questions })).toBe(false);
    }
  });
});
