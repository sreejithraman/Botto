import type { RequestQuestion } from "@botto/core/contract";
import { offersTextAnswer, resolveQuestionAnswers, selectQuestionChoice } from "@botto/core/domain";
import { color, radius, space } from "@botto/core/tokens";
import { SymbolView } from "expo-symbols";
import { Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { textStyle } from "../design/fonts";
import type { SpaceTone } from "./ReplyText";
import type { SpaceRequest, SpaceRequests } from "./useSpaceRequests";

export function RequestCards({ items, tone }: { items: SpaceRequests; tone: SpaceTone }) {
  return (
    <View style={styles.cards}>
      {[...items.requests, ...items.routines].map((row) => <RequestCard key={row.key} row={row} items={items} tone={tone} />)}
      {items.routineResults.map((run) => (
        <Text key={run.id} style={[styles.caption, { color: color.inkSecondary[tone] }]}>{run.routineName} · {run.result}</Text>
      ))}
    </View>
  );
}

function RequestCard({ row, items, tone }: { row: SpaceRequest; items: SpaceRequests; tone: SpaceTone }) {
  const { request, routine } = row;
  const unsupported = request.kind === "unsupported";
  const interactive = !row.ambiguous && !unsupported;
  const enabled = items.enabled && row.status === "ready" && (!routine || items.routineReady);
  const secondary = { color: color.inkSecondary[tone] };
  const control = { backgroundColor: color.paper[tone] };

  return (
    <View testID={`chat-request-${request.id}`}
      style={[styles.card, { backgroundColor: color.selection[tone], borderColor: color.selectionLine[tone] }]}>
      <View style={styles.kicker}>
        <SymbolView name={unsupported ? "desktopcomputer" : "questionmark.bubble.fill"} size={15}
          tintColor={color.onSelection[tone]} accessible={false} />
        <Text style={[styles.caption, { flexShrink: 1, color: color.onSelection[tone] }]}>
          {unsupported ? "Continue on Desktop" : routine?.name ?? "Needs you"}
        </Text>
      </View>
      <Text accessibilityRole="header" style={[styles.heading, { color: color.ink[tone] }]}>{request.title}</Text>
      {request.detail !== "" && <Text selectable style={[styles.detail, { color: color.ink[tone] }]}>{request.detail}</Text>}
      {row.ambiguous && <Text style={[styles.body, secondary]}>This request shows up twice, so Botto can’t tell which one to answer.</Text>}
      {unsupported && <Text style={[styles.body, secondary]}>Open T3 Code on your Mac to handle this request. Botto can’t safely complete it here.</Text>}
      {interactive && (
        <>
          {request.questions && <GroupedQuestions questions={request.questions} row={row} items={items} tone={tone} enabled={enabled} />}
          {request.choices.map((choice, index) => (
            <Pressable key={index} accessibilityRole="button" disabled={!enabled}
              testID={`chat-request-choice-${request.id}-${choice.id}`}
              onPress={() => items.choose(row, choice)} style={[styles.choice, control]}>
              <Text style={[styles.choiceText, { color: enabled ? color.action[tone] : color.inkSecondary[tone] }]}>{choice.label}</Text>
              <SymbolView name="arrow.up.right" size={13} tintColor={enabled ? color.action[tone] : color.inkSecondary[tone]} accessible={false} />
            </Pressable>
          ))}
          {offersTextAnswer(request) && (
            <View style={styles.editor}>
              <TextInput accessibilityLabel={`Your answer to ${request.title}`}
                testID={`chat-request-answer-${request.id}`}
                placeholder="Write your answer" placeholderTextColor={color.inkTertiary[tone]}
                value={row.draft} editable={items.enabled && (row.status === "ready" || row.status === "blocked")} multiline
                onChangeText={(text) => items.edit(row, text)}
                style={[styles.field, styles.body, control, { color: color.ink[tone] }]} />
              <Pressable accessibilityRole="button" accessibilityLabel="Submit answer"
                testID={`chat-request-submit-${request.id}`}
                disabled={!enabled || !row.draft.trim()} onPress={() => items.submit(row)}
                style={[styles.submit, { backgroundColor: enabled && row.draft.trim() ? color.action[tone] : color.surfaceStrong[tone] }]}>
                <SymbolView name="arrow.up" size={17} tintColor={enabled && row.draft.trim() ? color.onAction[tone] : color.inkSecondary[tone]} accessible={false} />
              </Pressable>
            </View>
          )}
          {request.kind === "approval" && request.choices.length === 0 && (
            <Text style={[styles.body, secondary]}>This request has no supported mobile choices. Open T3 Code on your Mac to respond.</Text>
          )}
          {items.connectionNotice === row.key && <Text accessibilityRole="alert" style={[styles.caption, secondary]}>{items.connecting ? "Connecting…" : "Reconnect to answer."}</Text>}
          {row.status === "sending" && <Text accessibilityRole="text" style={[styles.caption, secondary]}>Sending your answer…</Text>}
          {row.status === "answered" && <Text accessibilityRole="text" style={[styles.caption, secondary]}>Answer sent.</Text>}
          {row.notice && <Text accessibilityRole="alert" style={[styles.caption, { color: color.error[tone] }]}>{row.notice}</Text>}
        </>
      )}
    </View>
  );
}

function GroupedQuestions({ questions, row, items, tone, enabled }: {
  questions: readonly RequestQuestion[]; row: SpaceRequest; items: SpaceRequests; tone: SpaceTone; enabled: boolean;
}) {
  const canEditText = items.enabled && (row.status === "ready" || row.status === "blocked");
  const canSubmit = enabled && resolveQuestionAnswers(questions, row.answers) !== undefined;
  const control = { backgroundColor: color.paper[tone] };
  const ink = { color: color.ink[tone] };

  return (
    <View style={styles.questions}>
      {questions.map((question) => {
        const { header, prompt } = question;
        const answer = row.answers[question.id];
        const selectedChoices = new Set<string>(Array.isArray(answer) ? answer : []);
        return (
          <View key={question.id} style={[styles.question, { borderColor: color.selectionLine[tone] }]}>
            {header && header !== prompt && header !== row.request.title && (
              <Text style={[styles.caption, { color: color.inkSecondary[tone] }]}>{header}</Text>
            )}
            <Text accessibilityRole="header" style={[styles.choiceText, ink]}>
              {prompt}{!question.required && " (optional)"}
            </Text>
            {question.choices.map((choice) => {
              const selected = selectedChoices.has(choice.id);
              const tint = enabled ? color.action[tone] : color.inkSecondary[tone];
              return (
                <Pressable key={choice.id} accessibilityRole="button" accessibilityState={{ selected }}
                  disabled={!enabled}
                  onPress={() => items.editQuestion(row, question.id, (value) => selectQuestionChoice(question, value, choice.id))}
                  style={[styles.choice, styles.groupChoice, {
                    backgroundColor: selected ? color.selection[tone] : color.paper[tone],
                    borderColor: selected ? tint : "transparent",
                  }]}>
                  <SymbolView
                    name={question.multiSelect ? (selected ? "checkmark.square.fill" : "square") : (selected ? "smallcircle.filled.circle" : "circle")}
                    size={16} tintColor={selected ? tint : color.inkSecondary[tone]} accessible={false} />
                  <Text style={[styles.choiceText, { color: tint }]}>{choice.label}</Text>
                </Pressable>
              );
            })}
            {question.allowsTextAnswer && (
              <TextInput accessibilityLabel={`Your answer to ${question.prompt}`}
                placeholder="Write your answer" placeholderTextColor={color.inkTertiary[tone]}
                value={typeof answer === "string" ? answer : ""} editable={canEditText} multiline
                onChangeText={(text) => items.editQuestion(row, question.id, () => text)}
                style={[styles.field, styles.questionField, styles.body, control, ink]} />
            )}
          </View>
        );
      })}
      <Pressable accessibilityRole="button" disabled={!canSubmit} onPress={() => items.submit(row)}
        style={[styles.dialogButton, styles.groupSubmit, { backgroundColor: canSubmit ? color.action[tone] : color.surfaceStrong[tone] }]}>
        <Text style={[styles.choiceText, { color: canSubmit ? color.onAction[tone] : color.inkSecondary[tone] }]}>Send answers</Text>
      </Pressable>
    </View>
  );
}

export function RequestConfirmation({ items, tone }: { items: SpaceRequests; tone: SpaceTone }) {
  const value = items.confirmation;
  if (!value) return null;
  const cancel = () => items.dismiss(value);
  return (
    <Modal transparent animationType="fade" presentationStyle="overFullScreen" onRequestClose={cancel}>
      <SafeAreaView style={[styles.scrim, { backgroundColor: color.scrim[tone] }]}>
        <ScrollView bounces={false} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.dialogLayout}>
          <View accessibilityViewIsModal onAccessibilityEscape={cancel}
            style={[styles.dialog, { backgroundColor: color.raised[tone] }]}>
            <Text accessibilityRole="header" style={[styles.heading, { color: color.ink[tone] }]}>Allow future actions?</Text>
            <Text style={[styles.body, { color: color.inkSecondary[tone] }]}>
              This choice can let your bot run matching actions again without asking you. Only continue if you trust the scope described in this request.
            </Text>
            <Pressable accessibilityRole="button" testID="chat-request-cancel" style={styles.dialogButton} onPress={cancel}>
              <Text style={[styles.choiceText, { color: color.action[tone] }]}>Cancel</Text>
            </Pressable>
            <Pressable accessibilityRole="button" testID="chat-request-confirm" style={[styles.dialogButton, { backgroundColor: color.action[tone] }]}
              onPress={() => items.confirm(value)}>
              <Text style={[styles.choiceText, { color: color.onAction[tone] }]}>{value.choice.label}</Text>
            </Pressable>
          </View>
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  cards: { gap: space[3] },
  card: { borderRadius: radius.card, borderWidth: 1, padding: space[4], gap: space[3] },
  kicker: { flexDirection: "row", gap: space[2], alignItems: "center" },
  heading: textStyle("headline"),
  body: textStyle("body"),
  detail: textStyle("callout"),
  caption: textStyle("caption"),
  choice: {
    borderRadius: radius.medium, minHeight: 46, flexDirection: "row", alignItems: "center",
    justifyContent: "space-between", paddingHorizontal: space[3], paddingVertical: space[2], gap: space[3],
  },
  choiceText: { ...textStyle("callout"), fontWeight: "600", flexShrink: 1 },
  editor: { flexDirection: "row", alignItems: "flex-end", gap: space[2] },
  field: { flex: 1, minHeight: 44, maxHeight: 160, borderRadius: radius.medium, padding: space[3] },
  submit: { width: 44, height: 44, borderRadius: radius.pill, alignItems: "center", justifyContent: "center" },
  questions: { gap: space[3] },
  question: { borderTopWidth: 1, paddingTop: space[3], gap: space[2] },
  questionField: { flex: 0 },
  groupChoice: { borderWidth: 1, justifyContent: "flex-start", gap: space[2] },
  groupSubmit: { alignSelf: "flex-end", paddingHorizontal: space[3] },
  scrim: { flex: 1 },
  dialogLayout: { flexGrow: 1, justifyContent: "center", alignItems: "center", padding: space[5] },
  dialog: { width: "100%", maxWidth: 400, borderRadius: radius.card, padding: space[4], gap: space[3] },
  dialogButton: { minHeight: 44, alignItems: "center", justifyContent: "center", borderRadius: radius.medium, padding: space[2] },
});
