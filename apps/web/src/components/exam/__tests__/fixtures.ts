import type { AttemptDto, ExamSummaryDto, ResultDto } from "@vc/shared";

export const T0 = Date.parse("2026-12-18T10:00:00.000Z");
export const iso = (ms: number) => new Date(ms).toISOString();

export const RESULT: ResultDto = {
  attemptId: "att1",
  courseSlug: "dca",
  courseName: "DCA",
  score: 2,
  total: 3,
  percent: 66.67,
  grade: "B",
  passed: true,
  passPercent: 40,
  status: "SUBMITTED",
  submittedAt: "2026-12-18T10:10:00.000Z",
};

/** IN_PROGRESS attempt. Server clock = client clock + serverAhead ms; deadline = server start + 15 min. */
export function attempt(opts: { serverAhead?: number; minutesLeft?: number; selected?: (number | null)[] } = {}): AttemptDto {
  const serverNow = T0 + (opts.serverAhead ?? 0);
  const sel = opts.selected ?? [null, null, null];
  return {
    id: "att1",
    examId: "ex1",
    courseName: "DCA",
    status: "IN_PROGRESS",
    startedAt: iso(serverNow),
    deadlineAt: iso(serverNow + (opts.minutesLeft ?? 15) * 60_000),
    serverNow: iso(serverNow),
    durationMin: 15,
    questions: [
      { id: "q1", position: 1, text: "What does CPU stand for?", textHi: "CPU का पूरा नाम क्या है?", options: ["Central Processing Unit", "Computer Personal Unit", "Central Power Unit", "Control Program Unit"], selectedIndex: sel[0] },
      { id: "q2", position: 2, text: "Which key saves a file in MS Word?", options: ["Ctrl+S", "Ctrl+P", "Ctrl+V", "Ctrl+X"], selectedIndex: sel[1] },
      { id: "q3", position: 3, text: "1 KB equals?", options: ["1000 bytes", "1024 bytes", "512 bytes", "2048 bytes"], selectedIndex: sel[2] },
    ],
  };
}

export const finished = (result: ResultDto = RESULT): AttemptDto => ({
  ...attempt(),
  status: result.status,
  questions: [],
  result,
});

export const exam = (over: Partial<ExamSummaryDto> = {}): ExamSummaryDto => ({
  examId: "ex1",
  admissionId: "adm1",
  admissionNo: "VCS/ADM/2026/0001",
  courseSlug: "dca",
  courseName: "DCA",
  durationMin: 15,
  questionCount: 20,
  passPercent: 40,
  state: "AVAILABLE",
  ...over,
});
