import assert from "node:assert/strict";
import { test } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import AnswerPanel from "./AnswerPanel";
import { countWords, MAX_TYPED_ANSWER_CHARS, TypedAnswerForm } from "./TypedAnswerForm";

test("counts words without counting extra spaces or empty text", () => {
  assert.equal(countWords(""), 0);
  assert.equal(countWords("   "), 0);
  assert.equal(countWords("  a closure   keeps scope \n"), 4);
});

test("the form is labelled, limited to the server's answer length, and offers the microphone", () => {
  const html = renderToStaticMarkup(<TypedAnswerForm onSubmit={() => {}} onUseMicrophone={() => {}} />);
  assert.match(html, /<label[^>]*>[\s\S]*Type your answer/);
  assert.ok(html.includes(`maxLength="${MAX_TYPED_ANSWER_CHARS}"`));
  assert.match(html, /aria-live="polite"/);
  assert.match(html, /Use microphone instead/);
  assert.match(html, /<button[^>]*disabled=""[^>]*>Submit answer/); // nothing to submit yet
});

const noop = () => {};
const panel = (phase: "listening" | "recording") =>
  renderToStaticMarkup(
    <AnswerPanel
      phase={phase} liveTranscript="" processingLabel="" grading={null} transcript="" answerError="" isFollowup={false}
      isLastQuestion={false} onStartRecording={noop} onStopAndSubmit={noop} onSubmitTyped={noop} onRetry={noop}
      onRecordAgain={noop} onContinue={noop}
    />,
  );

test("while listening the candidate can record (labelled button) or choose to type", () => {
  const html = panel("listening");
  assert.match(html, /aria-label="Start recording your answer"/);
  assert.match(html, /Type your answer instead/);
});

test("typing is not offered mid-recording", () => {
  assert.doesNotMatch(panel("recording"), /Type your answer instead/);
});
