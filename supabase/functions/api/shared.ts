import { createClient } from "npm:@supabase/supabase-js@2";

export const sb = createClient(
  Deno.env.get("SUPABASE_URL")!,
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  { auth: { persistSession: false, autoRefreshToken: false } },
);

export const BOT_TOKEN = Deno.env.get("TELEGRAM_BOT_TOKEN") ?? "";
export const ADMIN_ID = Number(Deno.env.get("ADMIN_TELEGRAM_ID") ?? "0");
export const MINI_APP_URL = Deno.env.get("MINI_APP_URL") ?? "https://freakingugly.github.io/Masaj_pt/";
export const TZ = "Europe/Kyiv";

// deno-lint-ignore no-explicit-any
type Any = any;

const TELEGRAM_MAX_ATTEMPTS = 3;
const TELEGRAM_BASE_RETRY_MS = 500;
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export async function tg(method: string, body: Record<string, unknown>): Promise<Any> {
  if (!BOT_TOKEN) return { ok: false, description: "TELEGRAM_BOT_TOKEN is not set" };
  let last: Any = { ok: false, description: "Telegram request was not completed" };
  for (let attempt = 1; attempt <= TELEGRAM_MAX_ATTEMPTS; attempt++) {
    try {
      const r = await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/${method}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const j = await r.json().catch(() => ({
        ok: false,
        description: `Telegram returned HTTP ${r.status} without a valid JSON response`,
      })) as Any;
      if (j?.ok) return j;
      last = j;
      const errorCode = Number(j?.error_code ?? r.status);
      const retryable = r.status === 429 || r.status >= 500 || errorCode === 429 || errorCode >= 500;
      if (!retryable || attempt === TELEGRAM_MAX_ATTEMPTS) break;
      const retryAfter = Number(j?.parameters?.retry_after ?? 0);
      const waitMs = retryAfter > 0 ? retryAfter * 1000 : TELEGRAM_BASE_RETRY_MS * 2 ** (attempt - 1);
      if (waitMs > 60_000) break;
      console.warn("telegram retry", method, { attempt, errorCode, waitMs });
      await sleep(waitMs);
    } catch (e) {
      last = { ok: false, description: String(e) };
      if (attempt === TELEGRAM_MAX_ATTEMPTS) break;
      const waitMs = TELEGRAM_BASE_RETRY_MS * 2 ** (attempt - 1);
      console.warn("telegram network retry", method, { attempt, waitMs });
      await sleep(waitMs);
    }
  }
  console.error("telegram delivery failed", method, last?.description ?? "Unknown error");
  return last;
}

export const esc = (s: unknown) =>
  String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
export const hhmm = (t: string) => String(t).slice(0, 5);
export const fmtDate = (d: string) => String(d).split("-").reverse().join(".");

export async function recordNotificationDelivery(
  notificationId: string,
  channel: "in_app" | "telegram" | "email",
  status: "queued" | "sent" | "failed" | "skipped",
  details: { providerMessageId?: string | null; errorMessage?: string | null } = {},
) {
  const attemptedAt = new Date().toISOString();
  const { error } = await sb.from("notification_deliveries").upsert({
    notification_id: notificationId, channel, status,
    provider_message_id: details.providerMessageId ?? null,
    error_message: details.errorMessage ? String(details.errorMessage).slice(0, 1000) : null,
    attempted_at: attemptedAt,
    delivered_at: status === "sent" ? attemptedAt : null,
  }, { onConflict: "notification_id,channel" });
  if (error) console.error("notification delivery log failed", { notificationId, channel, status, error });
}

export async function createInAppNotification(payload: Record<string, unknown>): Promise<string | null> {
  const { data, error } = await sb.from("user_notifications").insert(payload).select("id").single();
  let notificationId = data?.id ? String(data.id) : null;
  if (error?.code === "23505" && typeof payload.dedupe_key === "string") {
    const { data: existing, error: lookupError } = await sb.from("user_notifications")
      .select("id").eq("dedupe_key", payload.dedupe_key).maybeSingle();
    if (lookupError) console.error("duplicate notification lookup failed", lookupError);
    notificationId = existing?.id ? String(existing.id) : null;
  } else if (error) {
    console.error("in-app notification insert failed", error);
    return null;
  }
  if (notificationId) await recordNotificationDelivery(notificationId, "in_app", "sent");
  return notificationId;
}

export async function sendTrackedTelegramNotification(
  notificationId: string | null,
  recipientUserId: string,
  message: string,
  replyMarkup?: Record<string, unknown>,
  telegramIdOverride?: number | string | null,
): Promise<boolean> {
  if (!notificationId) return false;
  let telegramId: number | string | null = telegramIdOverride ?? null;
  if (telegramId == null) {
    const { data: recipient, error: recipientError } = await sb.from("users")
      .select("telegram_id").eq("id", recipientUserId).maybeSingle();
    if (recipientError) {
      await recordNotificationDelivery(notificationId, "telegram", "failed", { errorMessage: recipientError.message });
      return false;
    }
    telegramId = recipient?.telegram_id ?? null;
  }
  if (!telegramId) {
    await recordNotificationDelivery(notificationId, "telegram", "skipped", { errorMessage: "Telegram account is not linked" });
    return false;
  }
  await recordNotificationDelivery(notificationId, "telegram", "queued");
  const result = await tg("sendMessage", {
    chat_id: String(telegramId), text: message,
    ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
  });
  if (result?.ok === true) {
    await recordNotificationDelivery(notificationId, "telegram", "sent", {
      providerMessageId: result.result?.message_id == null ? null : String(result.result.message_id),
    });
    return true;
  }
  await recordNotificationDelivery(notificationId, "telegram", "failed", {
    errorMessage: result?.description ?? "Telegram did not confirm delivery",
  });
  return false;
}


export async function audit(actor: number | null, action: string, target: string | null, details: Record<string, unknown> = {}) {
  const { error } = await sb.from("audit_logs").insert({ actor_telegram_id: actor, action, target_id: target, details });
  if (error) console.error("audit error", error);
}

/** Find or create the user row for a Telegram user; the ADMIN_TELEGRAM_ID always gets role admin. */
export async function ensureUser(tgUser: Any): Promise<Any> {
  const isAdmin = ADMIN_ID !== 0 && tgUser.id === ADMIN_ID;
  const fullName = [tgUser.first_name, tgUser.last_name].filter(Boolean).join(" ") || null;
  const { data: existing } = await sb.from("users").select("*").eq("telegram_id", tgUser.id).maybeSingle();
  if (!existing) {
    const { data, error } = await sb.from("users")
      .insert({ telegram_id: tgUser.id, username: tgUser.username ?? null, full_name: fullName, role: isAdmin ? "admin" : "patient" })
      .select().single();
    if (!error) return data;
    const { data: again } = await sb.from("users").select("*").eq("telegram_id", tgUser.id).single();
    return again;
  }
  const patch: Record<string, unknown> = {};
  if ((existing.username ?? null) !== (tgUser.username ?? null)) patch.username = tgUser.username ?? null;
  if (!existing.full_name && fullName) patch.full_name = fullName;
  if (isAdmin && existing.role !== "admin") patch.role = "admin";
  if (Object.keys(patch).length) {
    await sb.from("users").update(patch).eq("id", existing.id);
    return { ...existing, ...patch };
  }
  return existing;
}

export async function loadAppointment(id: string): Promise<Any | null> {
  const { data: a } = await sb.from("appointments").select("*").eq("id", id).maybeSingle();
  if (!a) return null;
  const [svc, spec, pat] = await Promise.all([
    sb.from("services").select("title,price,duration_minutes").eq("id", a.service_id).maybeSingle(),
    sb.from("specialists").select("id,display_name,user_id").eq("id", a.specialist_id).maybeSingle(),
    sb.from("users").select("id,telegram_id,username").eq("id", a.patient_user_id).maybeSingle(),
  ]);
  const specUser = spec.data
    ? (await sb.from("users").select("id,telegram_id").eq("id", spec.data.user_id).maybeSingle()).data
    : null;
  const service = svc.data ? {
    ...svc.data,
    title: a.service_title_snapshot ?? svc.data.title,
    price: a.service_price_snapshot ?? svc.data.price,
    duration_minutes: a.service_duration_snapshot ?? svc.data.duration_minutes,
  } : svc.data;
  return { a, service, specialist: spec.data, patient: pat.data, specialistUser: specUser };
}

export function appointmentBody(L: Any): string {
  const { a, service, specialist } = L;
  return `👤 Пацієнт: <b>${esc(a.patient_full_name)}</b>\n` +
    `📞 Тел: ${esc(a.patient_phone)}\n` +
    `💆 Послуга: ${esc(service?.title)} (${service?.duration_minutes} хв, ${Number(service?.price ?? 0)} грн)\n` +
    `🧑‍⚕️ Майстер: ${esc(specialist?.display_name)}\n` +
    `📅 Дата/час: ${fmtDate(a.appointment_date)}, ${hhmm(a.start_time)}–${hhmm(a.end_time)}` +
    (a.comment ? `\n💬 Побажання: ${esc(a.comment)}` : "");
}

export function staffKeyboard(id: string) {
  return {
    inline_keyboard: [
      [{ text: "✅ Підтвердити", callback_data: `ap:c:${id}` }, { text: "❌ Відхилити", callback_data: `ap:r:${id}` }],
      [{ text: "💬 Написати пацієнту", callback_data: `ap:w:${id}` }],
    ],
  };
}

export function canManage(actor: Any, L: Any): boolean {
  if (actor.role === "admin") return true;
  if (["specialist", "partner"].includes(actor.role)) return L.specialist?.user_id === actor.id;
  return false;
}

/** Confirm or reject a pending appointment (used by both the Mini App API and the bot). */
export async function decideAppointment(actor: Any, id: string, decision: "confirm" | "reject", reason?: string | null): Promise<Any> {
  const L = await loadAppointment(id);
  if (!L) return { ok: false, error: "Заявку не знайдено" };
  if (!canManage(actor, L)) return { ok: false, error: "Немає доступу до цієї заявки" };
  if (L.a.status !== "pending") return { ok: false, error: "Заявку вже оброблено" };

  const status = decision === "confirm" ? "confirmed" : "rejected";
  const { data, error } = await sb.from("appointments")
    .update({ status, rejection_reason: decision === "reject" ? (reason || null) : null, decided_by: actor.id })
    .eq("id", id).eq("status", "pending").select().maybeSingle();
  if (error || !data) return { ok: false, error: "Заявку вже оброблено" };

  L.a = data;
  await audit(actor.telegram_id, decision === "confirm" ? "appointment_confirmed" : "appointment_rejected", id, { reason: reason ?? null });

  if (L.patient?.id) {
    const when = `${fmtDate(data.appointment_date)} о ${hhmm(data.start_time)}`;
    const notificationTitle = decision === "confirm" ? "Запис підтверджено" : "Запис відхилено";
    const notificationBody = decision === "confirm"
      ? `Ваш запис підтверджено! Чекаємо на вас ${when}. ${L.service?.title ?? ""} · ${L.specialist?.display_name ?? ""}`
      : `На жаль, ваш запис на ${when} відхилено.` + (reason ? ` Причина: ${reason}` : "");
    const notificationId = await createInAppNotification({
      recipient_user_id: L.patient.id,
      notification_type: decision === "confirm" ? "appointment_confirmed" : "appointment_rejected",
      title: notificationTitle, body: notificationBody,
      data: { appointment_id: id, status, appointment_date: data.appointment_date, start_time: hhmm(data.start_time) },
      dedupe_key: "appointment-decision:" + id + ":" + status,
    });
    await sendTrackedTelegramNotification(notificationId, L.patient.id, (decision === "confirm" ? "✅ " : "❌ ") + notificationBody);
  }
  return { ok: true, L };
}
