import { type ReactNode, useState } from "react";

import type { PendingRequest, QuestionAnswers, RequestQuestion, RequestResponse } from "@botto/core/contract";
import { hasSameWireRevision, resolveQuestionAnswers, selectQuestionChoice } from "@botto/core/domain";
import { Button } from "./Button.tsx";

interface Props {
  readonly request: PendingRequest;
  readonly questions: readonly RequestQuestion[];
  readonly pending: boolean;
  readonly paused: boolean;
  readonly answered: boolean;
  readonly onRespond: (response: RequestResponse) => void;
}

export function RequestQuestions({ request, questions, pending, paused, answered, onRespond }: Props): ReactNode {
  const [draft, setDraft] = useState<{ request: PendingRequest; answers: QuestionAnswers }>({ request, answers: {} });
  if (!hasSameWireRevision(draft.request, request)) setDraft({ request, answers: {} });
  const { answers } = draft;
  const disabled = pending || answered;
  const canSend = !answered && !paused && resolveQuestionAnswers(questions, answers) !== undefined;

  return (
    <form className="b-needs__answers b-needs__questions" onSubmit={(event) => {
      event.preventDefault();
      if (canSend && !pending) onRespond({ kind: "answers", answers });
    }}>
      {questions.map((question) => {
        const { header, prompt } = question;
        const answer = answers[question.id];
        const selectedChoices = new Set<string>(Array.isArray(answer) ? answer : []);
        return (
          <fieldset className="b-needs__question" key={question.id} disabled={disabled}>
            <legend>
              {header && header !== prompt && header !== request.title && <span className="b-needs__question-header">{header}</span>}
              {prompt}{!question.required && " (optional)"}
            </legend>
            {question.choices.map((choice) => {
              const selected = selectedChoices.has(choice.id);
              return (
                <Button key={choice.id} variant="answer" aria-pressed={selected}
                  onClick={() => setDraft(({ answers }) => ({
                    request,
                    answers: { ...answers, [question.id]: selectQuestionChoice(question, answers[question.id], choice.id) },
                  }))}>
                  <span aria-hidden="true" className="b-needs__choice-mark" data-multiple={question.multiSelect} />
                  {choice.label}
                </Button>
              );
            })}
            {question.allowsTextAnswer && (
              <textarea className="b-needs__input" rows={2} aria-label={`Your answer to: ${question.prompt}`}
                placeholder="Write your answer" value={typeof answer === "string" ? answer : ""}
                onChange={(event) => {
                  const text = event.currentTarget.value;
                  setDraft(({ answers }) => ({ request, answers: { ...answers, [question.id]: text } }));
                }} />
            )}
          </fieldset>
        );
      })}
      <Button className="b-needs__submit-answers" type="submit" variant="primary" busy={pending} disabled={!canSend}>
        Send answers
      </Button>
    </form>
  );
}
