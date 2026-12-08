/**
 * Rules for answering a request, ported from BottoCore's `RequestChoice` and
 * `PendingRequest` (Sources/BottoCore/Domain.swift) so both clients agree.
 */
import type { PendingRequest, QuestionAnswers, RequestChoice, RequestQuestion, RequestResponse } from "../contract/model.ts";

/**
 * A choice that can let the bot run matching actions again without asking,
 * such as "Always allow". It needs the person's confirmation before it is sent.
 */
export function allowsFutureActions(choice: RequestChoice): boolean {
  const always = (text: string) => text.toLocaleLowerCase().includes("always");
  return always(choice.id) || always(choice.label);
}

export function offersTextAnswer(request: PendingRequest): boolean {
  return request.kind === "question" && request.questions === undefined &&
    (request.allowsTextAnswer ?? request.choices.length === 0);
}

/** Validate the answers against the current offered choices and preserve the question IDs. */
export function resolveQuestionAnswers(questions: readonly RequestQuestion[], answers: QuestionAnswers): QuestionAnswers | undefined {
  if (questions.length === 0 || Object.keys(answers).some((id) => !questions.some((question) => question.id === id))) return undefined;
  const entries: [string, QuestionAnswers[string]][] = [];
  for (const question of questions) {
    const answer = Object.hasOwn(answers, question.id) ? answers[question.id] : undefined;
    if (typeof answer === "string") {
      const value = answer.trim();
      if (!question.allowsTextAnswer) return undefined;
      if (value) entries.push([question.id, value]);
      else if (question.required) return undefined;
      else if (question.multiSelect) entries.push([question.id, []]);
    } else if (answer === undefined || Array.isArray(answer)) {
      const selected = [...new Set(answer)];
      if ((!question.multiSelect && selected.length > 1) ||
          selected.some((id) => !question.choices.some((choice) => choice.id === id))) return undefined;
      if (question.required && selected.length === 0) return undefined;
      if (question.multiSelect) entries.push([question.id, selected]);
      else if (selected[0] !== undefined) entries.push([question.id, selected[0]]);
    } else {
      return undefined;
    }
  }
  return entries.length > 0 ? Object.fromEntries(entries) : undefined;
}

export function selectQuestionChoice(
  question: RequestQuestion, answer: QuestionAnswers[string] | undefined, choiceId: string,
): readonly string[] {
  const selected = Array.isArray(answer) ? answer : [];
  if ((question.multiSelect || !question.required) && selected.includes(choiceId)) {
    return selected.filter((id) => id !== choiceId);
  }
  return question.multiSelect ? [...selected, choiceId] : [choiceId];
}

/** The released engine's answer map for the rendered request. */
export function requestAnswers(response: RequestResponse, request: PendingRequest): QuestionAnswers | undefined {
  if (request.kind !== "question") return undefined;
  if (request.questions !== undefined) {
    return response.kind === "answers" ? resolveQuestionAnswers(request.questions, response.answers) : undefined;
  }
  const id = request.questionId;
  if (id === undefined || response.kind === "answers") return undefined;
  if (response.kind === "choice") {
    return request.choices.some((choice) => choice.id === response.choiceId) ? { [id]: response.choiceId } : undefined;
  }
  const value = response.text.trim();
  if (!value) return undefined;
  const choice = request.choices.find((option) => option.id === value || option.label === value);
  if (choice) return { [id]: choice.id };
  return offersTextAnswer(request) ? { [id]: value } : undefined;
}

function sameChoices(first: readonly RequestChoice[], second: readonly RequestChoice[]): boolean {
  return first.length === second.length &&
    first.every((choice, index) => choice.id === second[index]?.id && choice.label === second[index]?.label);
}

function sameQuestions(first?: readonly RequestQuestion[], second?: readonly RequestQuestion[]): boolean {
  if (first === undefined || second === undefined) return first === second;
  return first.length === second.length && first.every((question, index) => {
    const other = second[index];
    return other !== undefined && question.id === other.id && question.header === other.header && question.prompt === other.prompt &&
      question.allowsTextAnswer === other.allowsTextAnswer && question.multiSelect === other.multiSelect &&
      question.required === other.required && sameChoices(question.choices, other.choices);
  });
}

/**
 * The same request, word for word, as the engine sent it: kind, ID, title,
 * detail, text entry and every choice in order. Text compares exactly, with no Unicode
 * normalization, so a request that changed in any way is a different one.
 */
export function hasSameWireRevision(first: PendingRequest, second: PendingRequest): boolean {
  return (
    first.kind === second.kind &&
    first.id === second.id &&
    first.title === second.title &&
    first.detail === second.detail &&
    first.questionId === second.questionId &&
    offersTextAnswer(first) === offersTextAnswer(second) &&
    sameChoices(first.choices, second.choices) &&
    sameQuestions(first.questions, second.questions)
  );
}
