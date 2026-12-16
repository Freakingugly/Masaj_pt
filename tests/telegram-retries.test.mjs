import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

const sharedFiles = [
  "../supabase/functions/api/shared.ts",
  "../supabase/functions/telegram-bot/shared.ts",
];

async function loadTelegramSender(relativePath, fetchImpl, waits = []) {
  const source = await readFile(new URL(relativePath, import.meta.url), "utf8");
  const start = source.indexOf("const TELEGRAM_MAX_ATTEMPTS");
  const end = source.indexOf("\n\nexport const esc", start);
  assert.ok(start >= 0 && end > start, `Telegram sender block exists in ${relativePath}`);
  const js = source.slice(start, end)
    .replace("export async function tg(method: string, body: Record<string, unknown>): Promise<Any>", "async function tg(method, body)")
    .replaceAll(": Any", "")
    .replaceAll(" as Any", "")
    .replaceAll(": number", "");
  const sandbox = {
    BOT_TOKEN: "test-token",
    fetch: fetchImpl,
    setTimeout(callback, ms) { waits.push(ms); callback(); return 1; },
    console: { warn() {}, error() {} },
  };
  vm.runInNewContext(js + "\nglobalThis.testTg = tg;", sandbox);
  return { tg: sandbox.testTg, waits };
}

for (const sharedPath of sharedFiles) {
  test(`${sharedPath}: returns successful Telegram response without retry`, async () => {
    let calls = 0;
    const { tg } = await loadTelegramSender(sharedPath, async () => {
      calls++;
      return { status: 200, json: async () => ({ ok: true, result: { message_id: 7 } }) };
    });
    const result = await tg("sendMessage", { chat_id: 123, text: "test" });
    assert.equal(result.ok, true);
    assert.equal(calls, 1);
  });

  test(`${sharedPath}: retries 429 using Telegram retry_after`, async () => {
    let calls = 0;
    const { tg, waits } = await loadTelegramSender(sharedPath, async () => {
      calls++;
      if (calls === 1) return { status: 429, json: async () => ({ ok: false, error_code: 429, parameters: { retry_after: 2 } }) };
      return { status: 200, json: async () => ({ ok: true }) };
    });
    assert.equal((await tg("sendMessage", {})).ok, true);
    assert.equal(calls, 2);
    assert.deepEqual(waits, [2000]);
  });

  test(`${sharedPath}: retries server errors with exponential backoff and stops after three attempts`, async () => {
    let calls = 0;
    const { tg, waits } = await loadTelegramSender(sharedPath, async () => {
      calls++;
      return { status: 503, json: async () => ({ ok: false, error_code: 503, description: "temporary" }) };
    });
    const result = await tg("sendMessage", {});
    assert.equal(result.ok, false);
    assert.equal(calls, 3);
    assert.deepEqual(waits, [500, 1000]);
  });

  test(`${sharedPath}: does not retry permanent client errors`, async () => {
    let calls = 0;
    const { tg, waits } = await loadTelegramSender(sharedPath, async () => {
      calls++;
      return { status: 400, json: async () => ({ ok: false, error_code: 400, description: "bad request" }) };
    });
    const result = await tg("sendMessage", {});
    assert.equal(result.error_code, 400);
    assert.equal(calls, 1);
    assert.deepEqual(waits, []);
  });

  test(`${sharedPath}: retries transient network failures`, async () => {
    let calls = 0;
    const { tg, waits } = await loadTelegramSender(sharedPath, async () => {
      calls++;
      if (calls === 1) throw new Error("temporary network failure");
      return { status: 200, json: async () => ({ ok: true }) };
    });
    assert.equal((await tg("sendMessage", {})).ok, true);
    assert.equal(calls, 2);
    assert.deepEqual(waits, [500]);
  });

  test(`${sharedPath}: refuses an excessive retry_after delay`, async () => {
    let calls = 0;
    const { tg, waits } = await loadTelegramSender(sharedPath, async () => {
      calls++;
      return { status: 429, json: async () => ({ ok: false, error_code: 429, parameters: { retry_after: 61 } }) };
    });
    assert.equal((await tg("sendMessage", {})).ok, false);
    assert.equal(calls, 1);
    assert.deepEqual(waits, []);
  });
}
