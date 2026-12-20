/**
 * !!! TEST-ONLY, READ-ONLY, LOCAL-ONLY database peek for the Phase 4 "pass" tests. !!!
 *
 * The API never sends correct answers (by design: the question bank stays private), so a test cannot score
 * above 0 % deterministically through the API alone. These helpers read `questions.correct_index` straight
 * from the LOCAL test database so a test can answer some or all questions correctly.
 *
 * Enabled only when ALL of these hold (otherwise `QA_DB_ENABLED` is false and the tests that need it skip):
 *   1. ALLOW_WRITES=1, so the Playwright write guard has already confirmed that WEB_URL/api and API_URL reach
 *      the same API process with `dbLocal: true` (e2e/support/write-guard.setup.ts);
 *   2. QA_DB_URL is set and its host is localhost / 127.0.0.1 / ::1 (checked here, before connecting);
 *   3. at first use, API_URL/api/v1/health is fetched again and must report `dbLocal: true`;
 *   4. every question id the test asks about must exist in QA_DB_URL's `questions` table, otherwise QA_DB_URL
 *      is not the database the test API uses and the helper throws instead of guessing.
 * The connection is opened with `default_transaction_read_only=on` and only runs SELECTs.
 * NEVER point QA_DB_URL at Neon or at the database in apps/api/.env.
 *
 * `pg` is not a dependency of tests/: it is loaded from apps/api/node_modules (the API already depends on it),
 * so nothing new is downloaded. Typed locally with the few members used here.
 */
import { resolve } from "node:path";
import { ALLOW_WRITES, API_URL } from "./env";
import { health } from "./write-guard.setup";

export const QA_DB_URL = (process.env.QA_DB_URL ?? "").trim();

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);

/** Host of a postgres URL ("" if it cannot be parsed). */
export function dbHost(url: string): string {
  try {
    return new URL(url).hostname.toLowerCase();
  } catch {
    return "";
  }
}

export const QA_DB_IS_LOCAL = QA_DB_URL !== "" && LOCAL_HOSTS.has(dbHost(QA_DB_URL));
/** True when the pass-path tests may read correct answers from the local DB. */
export const QA_DB_ENABLED = ALLOW_WRITES && QA_DB_IS_LOCAL;
export const QA_DB_SKIP_REASON = !ALLOW_WRITES
  ? "needs ALLOW_WRITES=1 (write guard confirms dbLocal) and QA_DB_URL=postgresql://…@localhost/… (LOCAL test DB, see TEST_PLAN §15)"
  : QA_DB_URL === ""
    ? "needs QA_DB_URL=postgresql://…@localhost:<port>/<db>: the LOCAL test DB, read-only, to know the correct answers (TEST_PLAN §15)"
    : `QA_DB_URL host "${dbHost(QA_DB_URL)}" is not localhost: refusing to read a non-local database`;

interface PgClient {
  connect(): Promise<void>;
  query<R>(sql: string, params?: unknown[]): Promise<{ rows: R[] }>;
  end(): Promise<void>;
}
type PgModule = { Client: new (cfg: { connectionString: string; options?: string; statement_timeout?: number }) => PgClient };

let verified: Promise<void> | undefined;

async function verifyLocal(): Promise<void> {
  if (!QA_DB_ENABLED) throw new Error(`[qa-db] disabled: ${QA_DB_SKIP_REASON}`);
  const h = await health(API_URL);
  if (h.dbLocal !== true) throw new Error(`[qa-db] ${API_URL} does not report dbLocal: true; refusing to read any database`);
}

async function withClient<T>(fn: (c: PgClient) => Promise<T>): Promise<T> {
  verified ??= verifyLocal();
  await verified;
  // Re-check right before connecting (defence in depth: QA_DB_URL is a module constant, but be explicit).
  if (!LOCAL_HOSTS.has(dbHost(QA_DB_URL))) throw new Error("[qa-db] QA_DB_URL is not local");
  const pgPath = resolve(__dirname, "../../../apps/api/node_modules/pg");
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const pg = require(pgPath) as PgModule;
  const client = new pg.Client({ connectionString: QA_DB_URL, options: "-c default_transaction_read_only=on", statement_timeout: 10_000 });
  await client.connect();
  try {
    return await fn(client);
  } finally {
    await client.end();
  }
}

/** questionId → correct_index for the given question ids (all must exist, see rule 4 above). */
export async function correctAnswers(questionIds: string[]): Promise<Map<string, number>> {
  return withClient(async (c) => {
    const { rows } = await c.query<{ id: string; correct_index: number }>(
      "select id::text as id, correct_index from questions where id::text = any($1::text[])",
      [questionIds],
    );
    const map = new Map(rows.map((r) => [r.id, Number(r.correct_index)]));
    const missing = questionIds.filter((id) => !map.has(id));
    if (missing.length) {
      throw new Error(`[qa-db] ${missing.length} question id(s) not found in QA_DB_URL: it is not the database the test API uses`);
    }
    return map;
  });
}

/** Number of active questions in an exam's bank (to check questions = min(questionCount, bank)). */
export async function examBank(examId: string): Promise<{ questionCount: number; activeQuestions: number; durationMin: number }> {
  return withClient(async (c) => {
    const { rows } = await c.query<{ question_count: number; duration_min: number; active: string }>(
      `select e.question_count, e.duration_min,
              (select count(*) from questions q where q.exam_id = e.id and q.is_active) as active
         from exams e where e.id::text = $1`,
      [examId],
    );
    if (!rows[0]) throw new Error(`[qa-db] exam ${examId} not found in QA_DB_URL: it is not the database the test API uses`);
    return { questionCount: Number(rows[0].question_count), activeQuestions: Number(rows[0].active), durationMin: Number(rows[0].duration_min) };
  });
}
