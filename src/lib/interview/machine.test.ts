import assert from "node:assert/strict";
import { test } from "node:test";
import type { CodeAnalysis } from "@/components/CodeSandbox";
import type { GradingResult } from "./grading";
import {
  avgScore, blendedScore, initialState, isActive, moodFor, nextStep, progressPct, reducer,
  resolveResume, timerRunning, toLegacyPhase,
  type ApiSession, type MachineEvent, type MachineState, type Phase,
} from "./machine";

const questions = [
  { id: 1, question: "Explain closures.", category: "technical", difficulty: "easy" },
  { id: 2, question: "Reverse a list.", category: "coding", difficulty: "medium" },
];

const session = (over: Partial<ApiSession> = {}): ApiSession => ({
  id: "s1", questions, topic: "React", difficulty: "easy", duration: "15 min", status: "ready", ...over,
});

const grading = (over: Partial<GradingResult> = {}): GradingResult => ({
  accuracy_score: 8, depth_score: 7, communication_score: 8, overall_score: 8,
  feedback: "Good.", needs_followup: false, is_complete: true, ...over,
});

const analysis = (over: Partial<CodeAnalysis> = {}): CodeAnalysis => ({
  verdict: "pass", time_complexity: "O(n)", space_complexity: "O(1)", correctness_score: 10, quality_score: 5,
  line_feedback: [], overall_feedback: "ok", has_counter_question: false, counter_question: "", suggested_fix: "",
  ...over,
});

const run = (events: MachineEvent[], from: MachineState = initialState) => events.reduce(reducer, from);
const loaded = (over: Partial<ApiSession> = {}) => run([{ type: "LOADED", session: session(over) }]);
const at = (phase: Phase, over: Partial<MachineState> = {}): MachineState => ({
  ...loaded(), phase, ...over,
});

test("a normal turn walks loading to feedback and tracks the score", () => {
  let s = loaded();
  assert.equal(s.phase, "ready");
  s = run([{ type: "START" }], s);
  assert.equal(s.phase, "asking");
  s = run([{ type: "SPEECH_DONE" }], s);
  assert.equal(s.phase, "listening");
  s = run([{ type: "RECORDING_STARTED" }], s);
  assert.equal(s.phase, "recording");
  s = run([{ type: "SUBMIT" }], s);
  assert.equal(s.phase, "transcribing");
  assert.equal(s.processingLabel, "Finishing your recording…");
  s = run([{ type: "TRANSCRIBING" }], s);
  assert.equal(s.processingLabel, "Transcribing your recording…");
  s = run([{ type: "TRANSCRIBED", transcript: "A closure keeps scope." }], s);
  assert.equal(s.phase, "grading");
  assert.equal(s.processingLabel, "Grading your answer…");
  assert.equal(s.transcript, "A closure keeps scope.");
  s = run([{ type: "GRADED", grading: grading() }], s);
  assert.equal(s.phase, "feedback");
  assert.equal(s.answeredCount, 1);
  assert.equal(s.cumulativeScore, 80);
  assert.equal(avgScore(s), 80);
});

test("a failed answer lands on feedback with the error and no grade; retry goes back to transcribing", () => {
  let s = at("grading", { transcript: "kept" });
  s = run([{ type: "ANSWER_FAILED", message: "quota" }], s);
  assert.equal(s.phase, "feedback");
  assert.equal(s.answerError, "quota");
  assert.equal(s.grading, null);
  assert.equal(s.transcript, "kept");
  assert.equal(s.answeredCount, 0);
  s = run([{ type: "SUBMIT" }], s);
  assert.equal(s.phase, "transcribing");
  assert.equal(s.answerError, "");
  assert.equal(s.transcript, "kept");
});

test("record again returns to listening and a new recording clears the old answer", () => {
  let s = at("feedback", { grading: grading(), transcript: "old", answerError: "e" });
  s = run([{ type: "RECORD_AGAIN" }], s);
  assert.equal(s.phase, "listening");
  s = run([{ type: "RECORDING_STARTED" }], s);
  assert.deepEqual([s.phase, s.grading, s.transcript, s.answerError], ["recording", null, "", ""]);
});

test("microphone failure is a fatal error", () => {
  const s = run([{ type: "RECORDING_FAILED", message: "Microphone access denied." }], at("listening"));
  assert.equal(s.phase, "error");
  assert.equal(s.error, "Microphone access denied.");
});

test("at most one follow-up per question, then the next question resets the turn", () => {
  const fu = grading({ needs_followup: true, followup_question: "Why?" });
  let s = at("feedback", { grading: fu });
  assert.deepEqual(nextStep(s), { kind: "followup", text: "Why?" });
  s = run([{ type: "ADVANCE" }], s);
  assert.deepEqual([s.phase, s.isFollowup, s.followupText, s.grading, s.transcript, s.index], ["asking", true, "Why?", null, "", 0]);
  // answering the follow-up, even with another follow-up requested, moves on
  s = run([{ type: "SPEECH_DONE" }, { type: "RECORDING_STARTED" }, { type: "SUBMIT" }, { type: "TRANSCRIBED", transcript: "x" }, { type: "GRADED", grading: fu }], s);
  assert.deepEqual(nextStep(s), { kind: "question", index: 1 });
  s = run([{ type: "ADVANCE" }], s);
  assert.deepEqual([s.phase, s.isFollowup, s.followupText, s.index], ["asking", false, "", 1]);
});

test("a follow-up is still asked on the last question; finishing keeps the index", () => {
  const last = at("feedback", { index: 1, grading: grading({ needs_followup: true, followup_question: "And?" }) });
  assert.equal(nextStep(last).kind, "followup");
  const done = at("feedback", { index: 1, grading: grading() });
  assert.deepEqual(nextStep(done), { kind: "finish" });
  const s = run([{ type: "ADVANCE" }], done);
  assert.deepEqual([s.phase, s.index], ["asking", 1]);
  assert.equal(run([{ type: "FINISHED" }], s).phase, "completing");
});

test("advancing clears code state; a follow-up keeps it", () => {
  const codeState = { codeAnalysis: analysis(), isAnalyzingCode: true, codeCounterQuestion: "q", isCodeCounterActive: true };
  const next = run([{ type: "ADVANCE" }], at("feedback", { ...codeState, grading: grading() }));
  assert.deepEqual([next.codeAnalysis, next.isAnalyzingCode, next.codeCounterQuestion, next.isCodeCounterActive], [null, false, "", false]);
  const fu = run([{ type: "ADVANCE" }], at("feedback", { ...codeState, grading: grading({ needs_followup: true, followup_question: "Why?" }) }));
  assert.equal(fu.codeAnalysis, codeState.codeAnalysis);
  assert.equal(fu.isCodeCounterActive, true);
});

test("report: requested, failed, retried, ready", () => {
  let s = at("completing", { reportError: "old" });
  s = run([{ type: "REPORT_REQUESTED" }], s);
  assert.equal(s.reportError, "");
  s = run([{ type: "REPORT_FAILED", message: "boom" }], s);
  assert.deepEqual([s.phase, s.reportError], ["completing", "boom"]);
  s = run([{ type: "REPORT_REQUESTED" }, { type: "REPORT_READY", reportId: "r1" }], s);
  assert.deepEqual([s.phase, s.reportId, s.reportError], ["done", "r1", ""]);
});

test("code analysis blends with an existing verbal grade exactly once per call", () => {
  // verbal 8 -> blended round(3.2 + 4 + 1) = 8; (8*10) swapped for (8*10)
  const base = at("feedback", { grading: grading({ overall_score: 6 }), cumulativeScore: 60, answeredCount: 1 });
  assert.equal(blendedScore(grading({ overall_score: 6 }), analysis()), Math.round(2.4 + 4 + 1));
  const s = run([{ type: "CODE_ANALYSIS_STARTED" }, { type: "CODE_ANALYZED", analysis: analysis() }, { type: "CODE_ANALYSIS_DONE" }], base);
  assert.equal(s.cumulativeScore, 60 - 60 + popBlend());
  assert.equal(s.isAnalyzingCode, false);
  assert.ok(s.codeAnalysis);
  function popBlend() { return Math.round(2.4 + 4 + 1) * 10; }
});

test("code analysis without a verbal grade leaves the score alone; a missing analysis becomes null", () => {
  const s = run([{ type: "CODE_ANALYZED", analysis: analysis() }], at("listening", { cumulativeScore: 40 }));
  assert.equal(s.cumulativeScore, 40);
  assert.equal(run([{ type: "CODE_ANALYZED", analysis: undefined }], s).codeAnalysis, null);
});

test("a code counter-question is spoken as a follow-up, but never reopens a finished interview", () => {
  const s = run([{ type: "CODE_FOLLOWUP", question: "Complexity?" }], at("recording"));
  assert.deepEqual([s.phase, s.isFollowup, s.followupText, s.isCodeCounterActive, s.codeCounterQuestion], ["asking", true, "Complexity?", true, "Complexity?"]);
  assert.equal(run([{ type: "SPEECH_DONE" }], s).phase, "listening");
  for (const phase of ["completing", "done", "ready", "error"] as const) {
    const ignored = at(phase);
    assert.equal(reducer(ignored, { type: "CODE_FOLLOWUP", question: "x" }), ignored);
  }
});

test("a typed answer goes from listening straight to grading, skipping the microphone", () => {
  let s = at("listening");
  s = run([{ type: "SUBMIT_TYPED" }], s);
  assert.equal(s.phase, "transcribing");
  assert.equal(s.processingLabel, "Sending your answer…");
  s = run([{ type: "TRANSCRIBED", transcript: "A closure keeps scope." }, { type: "GRADED", grading: grading() }], s);
  assert.equal(s.phase, "feedback");
  assert.equal(s.answeredCount, 1);
  assert.equal(s.transcript, "A closure keeps scope.");
});

test("events that do not apply in the current phase are ignored (same object returned)", () => {
  const cases: [Phase, MachineEvent][] = [
    ["ready", { type: "SPEECH_DONE" }],
    ["listening", { type: "SUBMIT" }],
    ["recording", { type: "SUBMIT_TYPED" }],
    ["feedback", { type: "SUBMIT_TYPED" }],
    ["asking", { type: "SUBMIT_TYPED" }],
    ["asking", { type: "RECORDING_STARTED" }],
    ["recording", { type: "ADVANCE" }],
    ["feedback", { type: "GRADED", grading: grading() }],
    ["listening", { type: "ANSWER_FAILED", message: "x" }],
    ["asking", { type: "REPORT_READY", reportId: "r" }],
    ["done", { type: "REPORT_FAILED", message: "x" }],
    ["error", { type: "START" }],
    ["feedback", { type: "FINISHED" }],
    ["ready", { type: "LOAD_FAILED", message: "x" }],
  ];
  for (const [phase, event] of cases) {
    const s = at(phase);
    assert.equal(reducer(s, event), s, `${event.type} should be ignored in ${phase}`);
  }
  const ready = at("ready");
  assert.equal(reducer(ready, { type: "LOADED", session: session() }), ready, "a second load never resets progress");
});

test("load failures are reported", () => {
  const s = run([{ type: "LOAD_FAILED", message: "Not authenticated" }]);
  assert.deepEqual([s.phase, s.error], ["error", "Not authenticated"]);
});

test("resume: abandoned, finished with a report, report pending, all answered, mid-way", () => {
  assert.equal(resolveResume(session({ status: "abandoned" })).kind, "error");
  assert.deepEqual(resolveResume(session({ status: "completed", reportId: "r9" })), { kind: "done", reportId: "r9" });
  assert.deepEqual(resolveResume(session({ status: "completed", reportId: null })), { kind: "report", index: 0 });
  for (const status of ["grading", "report_failed"]) {
    assert.equal(resolveResume(session({ status })).kind, "report");
  }
  const all = resolveResume(session({ status: "live", progress: { nextIndex: 2, answeredCount: 2, scoreSum: 150 } }));
  assert.deepEqual(all, { kind: "report", index: 1 });
  const mid = resolveResume(session({ status: "in_progress", progress: { nextIndex: 1, answeredCount: 1, scoreSum: 70 } }));
  assert.deepEqual(mid, { kind: "ready", index: 1 });
  assert.deepEqual(resolveResume(session({ status: "pending" })), { kind: "ready", index: 0 });
});

test("loading applies saved progress, and each resume kind lands in the right phase", () => {
  const mid = loaded({ status: "live", progress: { nextIndex: 1, answeredCount: 1, scoreSum: 70 } });
  assert.deepEqual([mid.phase, mid.index, mid.answeredCount, mid.cumulativeScore, avgScore(mid)], ["ready", 1, 1, 70, 70]);
  assert.equal(mid.session?.topic, "React");
  assert.equal(progressPct(mid), 50);
  assert.equal(loaded({ status: "completed", reportId: "r1" }).phase, "done");
  assert.equal(loaded({ status: "completed", reportId: "r1" }).reportId, "r1");
  assert.equal(loaded({ status: "grading" }).phase, "completing");
  const abandoned = loaded({ status: "abandoned" });
  assert.equal(abandoned.phase, "error");
  assert.match(abandoned.error, /abandoned/);
});

test("legacy phase names, mood, timer and active set stay what the old page used", () => {
  const expected: Record<Phase, [string, string, boolean, boolean]> = {
    //            legacy       mood         timer  active
    loading:      ["loading",    "idle",      false, false],
    ready:        ["ready",      "idle",      false, false],
    asking:       ["speaking",   "speaking",  true,  true],
    listening:    ["listening",  "listening", true,  true],
    recording:    ["recording",  "listening", true,  true],
    transcribing: ["processing", "thinking",  false, true],
    grading:      ["processing", "thinking",  false, true],
    feedback:     ["feedback",   "idle",      false, true],
    completing:   ["completed",  "idle",      false, false],
    done:         ["completed",  "idle",      false, false],
    error:        ["error",      "idle",      false, false],
  };
  for (const [phase, [legacy, mood, timer, active]] of Object.entries(expected) as [Phase, [string, string, boolean, boolean]][]) {
    assert.equal(toLegacyPhase(phase), legacy, phase);
    assert.equal(moodFor(phase), mood, phase);
    assert.equal(timerRunning(phase), timer, phase);
    assert.equal(isActive(phase), active, phase);
  }
});

test("report progress is recorded while completing and cleared when a retry starts", () => {
  let s = at("completing");
  s = run([{ type: "REPORT_PROGRESS", step: "writing" }], s);
  assert.equal(s.reportStep, "writing");
  s = run([{ type: "REPORT_REQUESTED" }], s);
  assert.equal(s.reportStep, "");
  assert.equal(run([{ type: "REPORT_PROGRESS", step: "saving" }], at("asking")).reportStep, "");
});
