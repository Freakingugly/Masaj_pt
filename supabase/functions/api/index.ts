import {
  sb, tg, esc, hhmm, fmtDate, audit, ensureUser, loadAppointment, appointmentBody, staffKeyboard,
  decideAppointment, createInAppNotification, sendTrackedTelegramNotification, BOT_TOKEN, ADMIN_ID, TZ,
} from "./shared.ts";
import { countAppointmentsOutsideWeeklySchedule } from "./schedule-guards.mjs";
import { linkTelegramProfile, verifyBrowserSession as verifyBrowserSessionWithClient, verifyConfirmedAuthUser as verifyConfirmedAuthUserWithClient } from "./browser-auth.ts";

// deno-lint-ignore no-explicit-any
type Any = any;

const BUFFER = 10;          // minutes between clients
const MIN_LEAD = 30;        // minutes before the slot start when booking is still allowed (today)
const MAX_DAYS = 60;         // how far ahead patients may book
const CANCEL_MIN_HOURS = 2; // patient may cancel at least N hours before start
const MAX_PENDING = 2;

class HttpError extends Error {
  constructor(public status: number, message: string, public retryAfterSeconds?: number) { super(message); }
}
const bad = (m: string) => new HttpError(400, m);

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "content-type, x-telegram-init-data, authorization, apikey, x-client-info, x-referral-click-id",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Expose-Headers": "Retry-After",
};
const json = (body: unknown, status = 200, extraHeaders: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, ...extraHeaders, "Content-Type": "application/json; charset=utf-8" } });

// ---------- Telegram initData verification ----------
async function hmac(key: Uint8Array, data: string): Promise<Uint8Array> {
  const k = await crypto.subtle.importKey("raw", key, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(data)));
}
const toHex = (u: Uint8Array) => [...u].map((b) => b.toString(16).padStart(2, "0")).join("");
function safeEqual(a: string, b: string) {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}
async function verifyInitData(raw: string): Promise<Any> {
  if (!raw || !BOT_TOKEN) throw new HttpError(401, "Не авторизовано");
  const params = new URLSearchParams(raw);
  const hash = params.get("hash");
  if (!hash) throw new HttpError(401, "Не авторизовано");
  params.delete("hash");
  const dcs = [...params.entries()]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([k, v]) => `${k}=${v}`).join("\n");
  const secret = await hmac(new TextEncoder().encode("WebAppData"), BOT_TOKEN);
  const calc = toHex(await hmac(secret, dcs));
  if (!safeEqual(calc, hash)) throw new HttpError(401, "Недійсний підпис Telegram");
  const authDate = Number(params.get("auth_date"));
  if (!authDate || Date.now() / 1000 - authDate > 86400) throw new HttpError(401, "Сесія застаріла, відкрийте застосунок знову");
  let user: Any = null;
  try { user = JSON.parse(params.get("user") ?? "null"); } catch { /* ignore */ }
  if (!user?.id) throw new HttpError(401, "Не авторизовано");
  return user;
}

// ---------- Supabase Auth bearer verification (browser sessions) ----------
const authFailure = (status: number, message: string): never => { throw new HttpError(status, message); };
async function verifyConfirmedAuthUser(token: string): Promise<Any> {
  return await verifyConfirmedAuthUserWithClient(sb, token, authFailure);
}
async function verifyBrowserSession(token: string): Promise<Any> {
  return await verifyBrowserSessionWithClient(sb, token, authFailure);
}

// ---------- helpers ----------
const str = (v: unknown, max: number, field: string, required = false): string | null => {
  const s = v === undefined || v === null ? "" : String(v).trim();
  if (!s) { if (required) throw bad(`Поле «${field}» обовʼязкове`); return null; }
  if (s.length > max) throw bad(`Поле «${field}» занадто довге`);
  return s;
};
const uuid = (v: unknown): string => {
  if (typeof v !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v)) throw bad("Некоректний ідентифікатор");
  return v;
};
const intIn = (v: unknown, min: number, max: number, field: string): number => {
  const n = Number(v);
  if (!Number.isInteger(n) || n < min || n > max) throw bad(`Некоректне значення: ${field}`);
  return n;
};
const timeStr = (v: unknown, field: string): string => {
  if (typeof v !== "string" || !/^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/.test(v)) throw bad(`Некоректний час: ${field}`);
  return v.slice(0, 5);
};
const isDate = (s: unknown): s is string =>
  typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(Date.parse(s + "T00:00:00Z"));
const toMin = (t: string) => { const [h, m] = t.split(":"); return Number(h) * 60 + Number(m); };
const toTime = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
const addDays = (d: string, n: number) => {
  const x = new Date(d + "T00:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10);
};
function kyivNow() {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(new Date());
  const g = (t: string) => parts.find((p) => p.type === t)!.value;
  return { date: `${g("year")}-${g("month")}-${g("day")}`, minutes: Number(g("hour")) * 60 + Number(g("minute")) };
}
function normalizePhone(raw: string): string | null {
  const d = raw.replace(/\D/g, "");
  if (/^0\d{9}$/.test(d)) return "+38" + d;
  if (/^380\d{9}$/.test(d)) return "+" + d;
  if (/^\d{10,15}$/.test(d)) return "+" + d;
  return null;
}
function dbError(e: Any): HttpError {
  if (e?.code === "23505") return new HttpError(409, "Такий запис уже існує");
  if (e?.code === "23503") return new HttpError(400, "Повʼязаний запис не знайдено");
  if (e?.code === "23514") return new HttpError(400, "Некоректні дані");
  console.error("db error", e);
  return new HttpError(500, "Помилка бази даних");
}
function newReferralCode(): string { const bytes = crypto.getRandomValues(new Uint8Array(8)); return [...bytes].map(b => b.toString(16).padStart(2, "0")).join(""); }
async function applyReferralConversion(user: Any, clickIdRaw: string | null) {
  if (!clickIdRaw || !/^[0-9a-f-]{36}$/i.test(clickIdRaw)) return;
  const { data: click, error } = await sb.from("partner_referral_clicks")
    .select("id,clicked_at,partner_referral_codes(partner_profiles(owner_user_id))")
    .eq("id", clickIdRaw).maybeSingle();
  if (error) { console.error("referral lookup failed", error); return; }
  if (!click || new Date(click.clicked_at).getTime() > Date.now() || Date.now() - new Date(click.clicked_at).getTime() > 30 * 86400000) return;
  const ownerId = click.partner_referral_codes?.partner_profiles?.owner_user_id;
  if (!ownerId || ownerId === user.id || !user.created_at || new Date(user.created_at).getTime() < new Date(click.clicked_at).getTime()) return;
  const { error: updateError } = await sb.from("partner_referral_clicks").update({ converted_user_id: user.id, converted_at: new Date().toISOString() })
    .eq("id", click.id).is("converted_user_id", null);
  if (updateError && updateError.code !== "23505") console.error("referral conversion failed", updateError);
}
function need(user: Any, roles: string[]) {
  if (!roles.includes(user.role)) throw new HttpError(403, "Недостатньо прав");
}

async function enforceRateLimit(user: Any, bucket: string, limit: number, windowSeconds: number) {
  const { data, error } = await sb.rpc("consume_api_rate_limit", {
    p_bucket_key: `user:${user.id}:${bucket}`,
    p_limit: limit,
    p_window_seconds: windowSeconds,
  });
  if (error) {
    console.error("API rate limit check failed", error);
    throw new HttpError(503, "Сервіс тимчасово недоступний. Спробуйте пізніше.");
  }
  const result = Array.isArray(data) ? data[0] : data;
  if (result?.allowed !== true) {
    const retryAfter = Math.max(1, Number(result?.retry_after_seconds) || windowSeconds);
    throw new HttpError(429, `Забагато запитів. Спробуйте ще раз через ${retryAfter} с.`, retryAfter);
  }
}

async function enforceApiRateLimits(user: Any, method: string, path: string) {
  await enforceRateLimit(user, "all", user.role === "admin" ? 300 : 180, 60);
  if (method !== "POST") return;
  await enforceRateLimit(user, "writes", user.role === "admin" ? 120 : 60, 60);

  const rules: Record<string, { bucket: string; limit: number; seconds: number }> = {
    "/appointments": { bucket: "appointments", limit: 5, seconds: 600 },
    "/appointments/reschedule": { bucket: "reschedule", limit: 5, seconds: 600 },
    "/appointments/reschedule-request": { bucket: "reschedule-request", limit: 5, seconds: 600 },
    "/chat/send": { bucket: "chat-send", limit: 20, seconds: 60 },
    "/support/tickets": { bucket: "support-create", limit: 3, seconds: 3600 },
    "/reviews": { bucket: "review-create", limit: 5, seconds: 3600 },
    "/patient-reviews": { bucket: "patient-review-create", limit: 5, seconds: 3600 },
    "/staff/service": { bucket: "service-create", limit: 10, seconds: 3600 },
    "/staff/profile/upload/sign": { bucket: "profile-upload", limit: 10, seconds: 600 },
    "/staff/profile/upload/complete": { bucket: "profile-upload", limit: 10, seconds: 600 },
    "/staff/profile/media-delete": { bucket: "profile-media-delete", limit: 10, seconds: 600 },
    "/notifications/read": { bucket: "notification-read", limit: 60, seconds: 60 },
    "/partner/invitations": { bucket: "partner-invites", limit: 10, seconds: 3600 },
    "/partner/invitations/accept": { bucket: "partner-invite-accept", limit: 20, seconds: 3600 },
    "/partner/invitations/revoke": { bucket: "partner-invite-revoke", limit: 20, seconds: 3600 },
    "/partner/team/role": { bucket: "partner-team-role", limit: 20, seconds: 3600 },
    "/partner/team/remove": { bucket: "partner-team-remove", limit: 20, seconds: 3600 },
    "/partner/salon/services": { bucket: "partner-salon-services-read", limit: 60, seconds: 60 },
    "/partner/salon/service": { bucket: "partner-salon-service-write", limit: 30, seconds: 3600 },
    "/partner/salon/service/delete": { bucket: "partner-salon-service-delete", limit: 20, seconds: 3600 },
    "/partner/brand/products": { bucket: "partner-brand-products-read", limit: 60, seconds: 60 },
    "/partner/brand/product": { bucket: "partner-brand-product-write", limit: 30, seconds: 3600 },
    "/partner/brand/product/delete": { bucket: "partner-brand-product-delete", limit: 20, seconds: 3600 },
  };
  const rule = rules[path];
  if (rule) await enforceRateLimit(user, rule.bucket, rule.limit, rule.seconds);
}
const STAFF = ["specialist", "admin"];

// ---------- availability ----------
async function loadAvailability(specialistId: string, from: string, to: string): Promise<Any> {
  const [sch, ovr, ovrBlocks, apps] = await Promise.all([
    sb.from("work_schedule_intervals").select("day_of_week,start_time,end_time,is_active").eq("specialist_id", specialistId).eq("is_active", true),
    sb.from("schedule_overrides").select("override_date,is_day_off,custom_start,custom_end")
      .eq("specialist_id", specialistId).gte("override_date", from).lte("override_date", to),
    sb.from("schedule_override_intervals").select("override_date,start_time,end_time")
      .eq("specialist_id", specialistId).gte("override_date", from).lte("override_date", to),
    sb.from("appointments").select("id,appointment_date,start_time,end_time")
      .eq("specialist_id", specialistId).gte("appointment_date", from).lte("appointment_date", to)
      .in("status", ["pending", "confirmed"]),
  ]);
  for (const result of [sch, ovr, ovrBlocks, apps]) if (result.error) throw dbError(result.error);
  return { sch: sch.data ?? [], ovr: ovr.data ?? [], ovrBlocks: ovrBlocks.data ?? [], apps: apps.data ?? [] };
}

function slotsFor(date: string, data: Any, step: number, dur: number): string[] {
  const now = kyivNow();
  if (date < now.date || date > addDays(now.date, MAX_DAYS)) return [];
  const ov = data.ovr.find((o: Any) => o.override_date === date);
  let windows: { start: number; end: number }[] = [];
  if (ov) {
    if (!ov.is_day_off) {
      const blocks = data.ovrBlocks.filter((x: Any) => x.override_date === date);
      windows = blocks.length ? blocks.map((x: Any) => ({start:toMin(x.start_time),end:toMin(x.end_time)}))
        : (ov.custom_start && ov.custom_end ? [{start:toMin(ov.custom_start),end:toMin(ov.custom_end)}] : []);
    }
  } else {
    const dow = new Date(date + "T00:00:00Z").getUTCDay();
    windows = data.sch.filter((x: Any) => x.day_of_week === dow && x.is_active !== false)
      .map((x: Any) => ({start:toMin(x.start_time),end:toMin(x.end_time)}));
  }
  const busy = data.apps.filter((a: Any) => a.appointment_date === date)
    .map((a: Any) => [toMin(a.start_time), toMin(a.end_time)]);
  const out = new Set<string>();
  for (const win of windows) for (let s = win.start; s + dur <= win.end; s += step) {
    if (date === now.date && s < now.minutes + MIN_LEAD) continue;
    const e = s + dur;
    if (busy.some(([bs, be]: number[]) => s < be + BUFFER && e + BUFFER > bs)) continue;
    out.add(toTime(s));
  }
  return [...out].sort();
}

async function loadPair(user: Any, specialistId: unknown, serviceId: unknown, salonProfileId?: unknown) {
  const specialistUuid = uuid(specialistId), serviceUuid = uuid(serviceId);
  const [sp, sv] = await Promise.all([
    sb.from("specialists").select("*").eq("id", specialistUuid).eq("is_active", true).maybeSingle(),
    sb.from("services").select("*").eq("id", serviceUuid).maybeSingle(),
  ]);
  for (const result of [sp, sv]) if (result.error) throw dbError(result.error);
  if (!sp.data || !sv.data) throw new HttpError(404, "Спеціаліста або послугу не знайдено");
  if (salonProfileId) {
    const profileId = uuid(salonProfileId);
    const [profile, team, assignment] = await Promise.all([
      sb.from("partner_profiles").select("id,partner_type,status,is_public").eq("id", profileId)
        .eq("partner_type", "salon_spa_studio").eq("status", "approved").eq("is_public", true).maybeSingle(),
      sb.from("partner_team_specialists").select("specialist_id").eq("partner_profile_id", profileId)
        .eq("specialist_id", specialistUuid).eq("status", "active").maybeSingle(),
      sb.from("partner_salon_service_specialists").select("custom_price,custom_duration_minutes,is_active")
        .eq("partner_profile_id", profileId).eq("service_id", serviceUuid).eq("specialist_id", specialistUuid).eq("is_active", true).maybeSingle(),
    ]);
    if (profile.error) throw dbError(profile.error);
    if (team.error) throw dbError(team.error);
    if (assignment.error) throw dbError(assignment.error);
    if (!profile.data || !team.data || !assignment.data) throw bad("Цей спеціаліст не надає обрану послугу в цьому салоні");
    const { data: salonService, error: salonServiceError } = await sb.from("partner_salon_services")
      .select("service_id,title,description,duration_minutes,price,is_active")
      .eq("partner_profile_id", profileId).eq("service_id", serviceUuid).eq("is_active", true).maybeSingle();
    if (salonServiceError) throw dbError(salonServiceError);
    if (!salonService) throw bad("Послуга більше не доступна в цьому салоні");
    return { specialist: sp.data, service: { ...sv.data,
      title: salonService.title, description: salonService.description,
      price: assignment.data.custom_price ?? salonService.price,
      duration_minutes: assignment.data.custom_duration_minutes ?? salonService.duration_minutes,
      equipment_fee: 0, equipment_fee_title: "Індивідуальний інвентар" } };
  }
  if (!sv.data.is_active) throw new HttpError(404, "Спеціаліста або послугу не знайдено");
  const [link, priorCharge] = await Promise.all([
    sb.from("specialist_services").select("specialist_id,is_active,custom_price,custom_duration_minutes,custom_title,custom_description,equipment_fee,equipment_fee_title")
      .eq("specialist_id", specialistUuid).eq("service_id", serviceUuid).eq("is_active", true).maybeSingle(),
    sb.from("patient_service_equipment_charges").select("service_id").eq("patient_user_id", user.id).eq("specialist_id", specialistUuid).eq("service_id", serviceUuid).maybeSingle(),
  ]);
  if (link.error) throw dbError(link.error);
  if (priorCharge.error) throw dbError(priorCharge.error);
  if (!link.data) throw bad("Цей спеціаліст тимчасово не приймає записи на цю послугу");
  return { specialist: sp.data, service: { ...sv.data, title: link.data.custom_title ?? sv.data.title,
    description: link.data.custom_description ?? sv.data.description,
    price: link.data.custom_price ?? sv.data.price, duration_minutes: link.data.custom_duration_minutes ?? sv.data.duration_minutes,
    equipment_fee: priorCharge.data ? 0 : Number(link.data.equipment_fee || 0), equipment_fee_title: link.data.equipment_fee_title || "Індивідуальний інвентар" } };
}

// ---------- enrich appointment rows ----------
async function enrich(rows: Any[]): Promise<Any[]> {
  if (!rows.length) return [];
  const sids = [...new Set(rows.map((r) => r.service_id))];
  const pids = [...new Set(rows.map((r) => r.specialist_id))];
  const [s, p] = await Promise.all([
    sb.from("services").select("id,title,price,duration_minutes").in("id", sids),
    sb.from("specialists").select("id,display_name").in("id", pids),
  ]);
  const sm = new Map((s.data ?? []).map((x: Any) => [x.id, x]));
  const pm = new Map((p.data ?? []).map((x: Any) => [x.id, x]));
  return rows.map((r) => ({
    ...r,
    service_title: r.service_title_snapshot ?? (sm.get(r.service_id) as Any)?.title,
    service_price: r.service_price_snapshot ?? (sm.get(r.service_id) as Any)?.price,
    specialist_name: (pm.get(r.specialist_id) as Any)?.display_name,
  }));
}

async function unreadChatCounts(appointmentIds: string[], userId: string): Promise<Map<string, number>> {
  const counts = new Map<string, number>();
  if (!appointmentIds.length) return counts;
  const { data, error } = await sb.from("appointment_messages").select("appointment_id")
    .in("appointment_id", appointmentIds).neq("sender_user_id", userId).is("read_at", null);
  if (error) throw dbError(error);
  for (const row of data ?? []) counts.set(row.appointment_id, (counts.get(row.appointment_id) ?? 0) + 1);
  return counts;
}

async function chatAppointment(user: Any, id: string): Promise<Any> {
  const L = await loadAppointment(id);
  if (!L) throw new HttpError(404, "Запис не знайдено");
  const patientAccess = ["patient", "partner", "specialist"].includes(user.role) && L.a.patient_user_id === user.id;
  const specialistAccess = ["specialist", "partner"].includes(user.role) && L.specialist?.user_id === user.id;
  const partnerManagerAccess = await canManagePartnerAppointment(user, L.a);
  const adminAccess = user.role === "admin";
  if (!patientAccess && !specialistAccess && !partnerManagerAccess && !adminAccess) throw new HttpError(403, "Немає доступу до цього чату");
  return L;
}

function minutesUntil(date: string, startTime: string): number {
  const now = kyivNow();
  const dayDiff = (Date.parse(date + "T00:00:00Z") - Date.parse(now.date + "T00:00:00Z")) / 86400000;
  return dayDiff * 1440 + toMin(startTime) - now.minutes;
}

async function mySpecialist(user: Any) {
  const { data } = await sb.from("specialists").select("*").eq("user_id", user.id).maybeSingle();
  return data;
}
async function partnerManagedSpecialistIds(user: Any): Promise<string[]> {
  const { data: memberships, error: membershipError } = await sb.from("partner_members")
    .select("partner_profile_id").eq("user_id", user.id).eq("status", "active").in("member_role", ["owner", "manager"]);
  if (membershipError) throw dbError(membershipError);
  const profileIds = [...new Set((memberships ?? []).map((x: Any) => x.partner_profile_id))];
  if (!profileIds.length) return [];
  const { data: profiles, error: profileError } = await sb.from("partner_profiles")
    .select("id").in("id", profileIds).eq("partner_type", "salon_spa_studio").eq("status", "approved");
  if (profileError) throw dbError(profileError);
  const allowedProfiles = (profiles ?? []).map((x: Any) => x.id);
  if (!allowedProfiles.length) return [];
  const { data: links, error: linkError } = await sb.from("partner_team_specialists")
    .select("specialist_id").in("partner_profile_id", allowedProfiles).eq("status", "active");
  if (linkError) throw dbError(linkError);
  return [...new Set((links ?? []).map((x: Any) => x.specialist_id))];
}
async function notifySalonTeamForAppointment(
  appointment: Any,
  notificationType: string,
  title: string,
  body: string,
  dedupeKey: string,
  excludedUserIds: Array<string | null | undefined> = [],
): Promise<void> {
  // New appointments carry an immutable salon reference. Only legacy rows need
  // a best-effort lookup through historical service assignments.
  let profileIds: string[] = appointment.partner_profile_id
    ? [String(appointment.partner_profile_id)]
    : [];
  if (!profileIds.length) {
    const { data: assignments, error: assignmentError } = await sb.from("partner_salon_service_specialists")
      .select("partner_profile_id").eq("specialist_id", appointment.specialist_id)
      .eq("service_id", appointment.service_id).eq("is_active", true);
    if (assignmentError) {
      console.error("legacy salon appointment assignment lookup failed", assignmentError);
      return;
    }
    profileIds = [...new Set((assignments ?? []).map((row: Any) => String(row.partner_profile_id)))];
    // Old bookings have no stored salon ID. Never broadcast to multiple salons
    // when current assignments cannot identify the original booking context.
    if (profileIds.length !== 1) return;
  }
  if (!profileIds.length) return;
  const [profilesResult, membersResult] = await Promise.all([
    sb.from("partner_profiles").select("id,owner_user_id,display_name")
      .in("id", profileIds).eq("partner_type", "salon_spa_studio").eq("status", "approved"),
    sb.from("partner_members").select("partner_profile_id,user_id")
      .in("partner_profile_id", profileIds).eq("status", "active").in("member_role", ["owner", "manager"]),
  ]);
  if (profilesResult.error || membersResult.error) {
    console.error("salon appointment recipients lookup failed", profilesResult.error ?? membersResult.error);
    return;
  }
  const excluded = new Set(excludedUserIds.filter(Boolean).map(String));
  for (const profile of profilesResult.data ?? []) {
    const recipients = new Set<string>();
    if (profile.owner_user_id) recipients.add(String(profile.owner_user_id));
    for (const member of membersResult.data ?? []) {
      if (member.partner_profile_id === profile.id) recipients.add(String(member.user_id));
    }
    for (const recipientUserId of recipients) {
      if (excluded.has(recipientUserId)) continue;
      const salonName = profile.display_name || "вашого салону";
      const salonBody = `Салон «${salonName}»: ${body}`;
      const noticeId = await createInAppNotification({
        recipient_user_id: recipientUserId, notification_type: notificationType,
        title, body: salonBody,
        data: { appointment_id: appointment.id, partner_profile_id: profile.id },
        dedupe_key: dedupeKey + ":" + profile.id + ":" + recipientUserId,
      });
      await sendTrackedTelegramNotification(noticeId, recipientUserId, "🏢 " + salonBody);
    }
  }
}

async function requireApprovedTrainingCenter(profileId: string): Promise<Any> {
  const { data, error } = await sb.from("partner_profiles").select("id,partner_type,status").eq("id", profileId).maybeSingle();
  if (error) throw dbError(error);
  if (!data || data.partner_type !== "training_center" || data.status !== "approved")
    throw new HttpError(403, "Ця дія доступна лише схваленому навчальному центру");
  return data;
}

async function requireApprovedPartnerProfile(profileId: string, expectedType?: string): Promise<Any> {
  const { data, error } = await sb.from("partner_profiles")
    .select("id,partner_type,status").eq("id", profileId).maybeSingle();
  if (error) throw dbError(error);
  if (!data || data.status !== "approved" || (expectedType && data.partner_type !== expectedType))
    throw new HttpError(403, expectedType === "salon_spa_studio"
      ? "Ця дія доступна лише схваленому салону, SPA або студії"
      : "Партнерський профіль має бути схвалений для виконання цієї дії");
  return data;
}

async function requireSalonManager(user: Any, profileId: string): Promise<Any> {
  need(user, ["partner"]);
  const { data, error } = await sb.from("partner_members")
    .select("member_role,status,partner_profiles(partner_type,status)")
    .eq("partner_profile_id", profileId).eq("user_id", user.id).eq("status", "active").maybeSingle();
  if (error) throw dbError(error);
  const profile = (data as Any)?.partner_profiles;
  if (!data || !["owner", "manager"].includes(data.member_role) || profile?.partner_type !== "salon_spa_studio" || profile?.status !== "approved")
    throw new HttpError(403, "Керувати послугами можуть лише власник або менеджер схваленого салону");
  return { ...data, profile };
}
async function requireBrandManager(user: Any, profileId: string): Promise<Any> {
  need(user, ["partner"]);
  const { data, error } = await sb.from("partner_members")
    .select("member_role,status,partner_profiles(partner_type,status)")
    .eq("partner_profile_id", profileId).eq("user_id", user.id).eq("status", "active").maybeSingle();
  if (error) throw dbError(error);
  const profile = (data as Any)?.partner_profiles;
  if (!data || !["owner", "manager"].includes(data.member_role) || profile?.partner_type !== "brand_supplier" || profile?.status !== "approved")
    throw new HttpError(403, "Керувати каталогом можуть лише власник або менеджер схваленого бренду");
  return { ...data, profile };
}
async function validateSalonSpecialists(profileId: string, ids: string[]): Promise<void> {
  if (!ids.length) return;
  const { data, error } = await sb.from("partner_team_specialists")
    .select("specialist_id,specialists!inner(id,is_active)")
    .eq("partner_profile_id", profileId).eq("status", "active").in("specialist_id", ids);
  if (error) throw dbError(error);
  const valid = new Set((data ?? []).filter((row: Any) => row.specialists?.is_active).map((row: Any) => row.specialist_id));
  if (valid.size !== ids.length) throw new HttpError(409, "Можна призначати послугу лише спеціалістам з активною згодою на участь у команді салону");
}
async function canManagePartnerSpecialist(user: Any, specialistId: string): Promise<boolean> {
  if (user.role === "partner") {
    const own = await mySpecialist(user);
    if (own?.id === specialistId) return true;
  }
  const ids = await partnerManagedSpecialistIds(user);
  return ids.includes(specialistId);
}

async function canManagePartnerAppointment(user: Any, appointment: Any): Promise<boolean> {
  if (user.role !== "partner") return false;
  const own = await mySpecialist(user);
  if (own?.id === appointment.specialist_id) return true;
  if (appointment.partner_profile_id) {
    const [membership, profile] = await Promise.all([
      sb.from("partner_members").select("id").eq("partner_profile_id", appointment.partner_profile_id)
        .eq("user_id", user.id).eq("status", "active").in("member_role", ["owner", "manager"]).maybeSingle(),
      sb.from("partner_profiles").select("id").eq("id", appointment.partner_profile_id)
        .eq("partner_type", "salon_spa_studio").eq("status", "approved").maybeSingle(),
    ]);
    if (membership.error) throw dbError(membership.error);
    if (profile.error) throw dbError(profile.error);
    if (membership.data && profile.data) return true;
  }
  // Legacy appointments have no persisted salon ID; retain the old active-team
  // check rather than guessing which salon originally owned the booking.
  return await canManagePartnerSpecialist(user, appointment.specialist_id);
}

async function partnerAppointmentSpecialistIds(user: Any): Promise<string[]> {
  if (user.role !== "partner") return [];
  const activeTeamIds = await partnerManagedSpecialistIds(user);
  const { data: memberships, error: membershipError } = await sb.from("partner_members")
    .select("partner_profile_id").eq("user_id", user.id).eq("status", "active").in("member_role", ["owner", "manager"]);
  if (membershipError) throw dbError(membershipError);
  const profileIds = [...new Set((memberships ?? []).map((row: Any) => row.partner_profile_id))];
  if (!profileIds.length) return activeTeamIds;
  const { data: profiles, error: profileError } = await sb.from("partner_profiles").select("id")
    .in("id", profileIds).eq("partner_type", "salon_spa_studio").eq("status", "approved");
  if (profileError) throw dbError(profileError);
  const approvedIds = (profiles ?? []).map((row: Any) => row.id);
  if (!approvedIds.length) return activeTeamIds;
  const specialistIds = new Set<string>(activeTeamIds);
  const pageSize = 500;
  for (let offset = 0; ; offset += pageSize) {
    const { data: appointments, error: appointmentsError } = await sb.from("appointments").select("specialist_id")
      .in("partner_profile_id", approvedIds).range(offset, offset + pageSize - 1);
    if (appointmentsError) throw dbError(appointmentsError);
    for (const appointment of appointments ?? []) specialistIds.add(appointment.specialist_id);
    if (!appointments || appointments.length < pageSize) break;
  }
  return [...specialistIds];
}

async function targetSpecialistId(user: Any, requested: unknown): Promise<string> {
  if (["specialist", "partner"].includes(user.role)) {
    const own = await mySpecialist(user);
    if (user.role === "specialist" && !own) throw new HttpError(404, "Профіль спеціаліста не знайдено");
    if ((requested == null || requested === "") && own) return own.id;
    const requestedId = uuid(requested);
    if (own?.id === requestedId) return own.id;
    if (user.role === "partner" && await canManagePartnerSpecialist(user, requestedId)) return requestedId;
    throw new HttpError(403, "Ви можете керувати лише власним профілем або спеціалістами своєї партнерської команди");
  }
  const requestedId = uuid(requested);
  need(user, ["admin"]);
  return requestedId;
}

async function targetPersonalServiceSpecialistId(user: Any, requested: unknown): Promise<string> {
  if (user.role === "partner") {
    const own = await mySpecialist(user);
    if (!own) throw new HttpError(403, "Особисті послуги доступні лише у власному профілі спеціаліста. Послуги салону керуються окремо.");
    if (requested != null && requested !== "" && uuid(requested) !== own.id)
      throw new HttpError(403, "Власник або менеджер салону не може змінювати особистий прайс іншого спеціаліста");
    return own.id;
  }
  return await targetSpecialistId(user, requested);
}


// ---------- router ----------
async function route(method: string, path: string, c: { user: Any; body: Any; q: URLSearchParams }): Promise<Any> {
  const { user, body, q } = c;
  switch (`${method} ${path}`) {
    case "GET /patient/profile": {
      need(user, ["patient", "partner"]);
      const [account, appointmentsResult, reviewsResult] = await Promise.all([
        sb.from("users").select("full_name,email,phone,phone_verified_at,created_at").eq("id", user.id).maybeSingle(),
        sb.from("appointments").select("id,status").eq("patient_user_id", user.id),
        sb.from("patient_reviews").select("rating").eq("patient_user_id", user.id),
      ]);
      if (account.error) throw dbError(account.error);
      if (appointmentsResult.error) throw dbError(appointmentsResult.error);
      if (reviewsResult.error) throw dbError(reviewsResult.error);
      const reviews = reviewsResult.data ?? [];
      const completed = (appointmentsResult.data ?? []).filter((a: Any) => a.status === "completed").length;
      const average = reviews.length ? Math.round(reviews.reduce((sum: number, r: Any) => sum + Number(r.rating), 0) / reviews.length * 10) / 10 : null;
      return { profile: { full_name: account.data?.full_name ?? user.full_name, email: account.data?.email ?? null, phone: account.data?.phone ?? null, phone_verified_at: account.data?.phone_verified_at ?? null, registered_at: account.data?.created_at ?? null, completed_services: completed, rating_average: average, rating_count: reviews.length } };
    }

    case "GET /staff/patient-profile": {
      need(user, [...STAFF, "partner"]);
      const appointmentId = uuid(q.get("appointment_id"));
      const { data: appointment, error: appointmentError } = await sb.from("appointments")
        .select("id,patient_user_id,patient_full_name,specialist_id,partner_profile_id").eq("id", appointmentId).maybeSingle();
      if (appointmentError) throw dbError(appointmentError);
      if (!appointment) throw new HttpError(404, "Запис не знайдено");
      if (user.role === "specialist") {
        const specialist = await mySpecialist(user);
        if ((!specialist || specialist.id !== appointment.specialist_id) && !(await canManagePartnerAppointment(user, appointment)))
          throw new HttpError(403, "Немає доступу до профілю цього пацієнта");
      } else if (user.role === "partner" && !(await canManagePartnerAppointment(user, appointment))) {
        throw new HttpError(403, "Цей пацієнт не належить до записів вашої партнерської команди");
      }
      if (!appointment.patient_user_id) throw new HttpError(404, "Для цього запису немає прив’язаного профілю пацієнта");
      const [account, appointmentsResult, reviewsResult] = await Promise.all([
        sb.from("users").select("full_name,created_at").eq("id", appointment.patient_user_id).maybeSingle(),
        sb.from("appointments").select("id,status").eq("patient_user_id", appointment.patient_user_id),
        sb.from("patient_reviews").select("rating").eq("patient_user_id", appointment.patient_user_id),
      ]);
      if (account.error) throw dbError(account.error);
      if (appointmentsResult.error) throw dbError(appointmentsResult.error);
      if (reviewsResult.error) throw dbError(reviewsResult.error);
      const reviews = reviewsResult.data ?? [];
      const completed = (appointmentsResult.data ?? []).filter((a: Any) => a.status === "completed").length;
      const average = reviews.length ? Math.round(reviews.reduce((sum: number, r: Any) => sum + Number(r.rating), 0) / reviews.length * 10) / 10 : null;
      return { profile: { full_name: account.data?.full_name ?? appointment.patient_full_name, registered_at: account.data?.created_at ?? null, completed_services: completed, rating_average: average, rating_count: reviews.length } };
    }

    case "GET /notifications": {
      const [{ data, error }, { count, error: countError }] = await Promise.all([
        sb.from("user_notifications").select("id,notification_type,title,body,data,read_at,created_at")
          .eq("recipient_user_id", user.id).order("created_at", { ascending: false }).limit(50),
        sb.from("user_notifications").select("id", { count: "exact", head: true })
          .eq("recipient_user_id", user.id).is("read_at", null),
      ]);
      if (error) throw dbError(error);
      if (countError) throw dbError(countError);
      const notificationIds = (data ?? []).map((item: Any) => item.id);
      const { data: deliveries, error: deliveryError } = notificationIds.length
        ? await sb.from("notification_deliveries").select("notification_id,channel,status,error_message,attempted_at,delivered_at")
            .in("notification_id", notificationIds)
        : { data: [], error: null };
      if (deliveryError) throw dbError(deliveryError);
      return { notifications: (data ?? []).map((item: Any) => ({
        ...item, deliveries: (deliveries ?? []).filter((delivery: Any) => delivery.notification_id === item.id),
      })), unread_count: count ?? 0 };
    }

    case "POST /notifications/read": {
      const notificationId = body.id == null ? null : uuid(body.id);
      let query = sb.from("user_notifications").update({ read_at: new Date().toISOString() })
        .eq("recipient_user_id", user.id).is("read_at", null);
      if (notificationId) query = query.eq("id", notificationId);
      const { data, error } = await query.select("id");
      if (error) throw dbError(error);
      if (notificationId && !(data ?? []).length) throw new HttpError(404, "Сповіщення не знайдено або вже прочитане");
      return { ok: true, updated: (data ?? []).length };
    }

    case "GET /partner/application": {
      const { data, error } = await sb.from("partner_applications").select("id,partner_type,applicant_name,status,admin_note,created_at,updated_at").eq("applicant_user_id", user.id).order("created_at", { ascending: false }).limit(10);
      if (error) throw dbError(error);
      return { applications: data ?? [] };
    }

    case "POST /partner/application": {
      if (!["patient", "specialist"].includes(user.role)) throw new HttpError(403, "Подати партнерську заявку можна з особистого профілю");
      const partnerType = str(body.partner_type, 40, "Тип партнера", true)!;
      if (!["specialist", "salon_spa_studio", "brand_supplier", "training_center"].includes(partnerType)) throw bad("Оберіть коректний тип партнера");
      const applicantName = str(body.applicant_name ?? user.full_name, 160, "Ім’я", true)!;
      const phone = normalizePhone(str(body.phone ?? user.phone, 30, "Телефон", true)!);
      if (!phone) throw bad("Вкажіть коректний номер телефону");
      const email = String(user.email ?? "").trim().toLowerCase();
      if (!email || !user.email_verified_at) throw new HttpError(409, "Для партнерської заявки спочатку підтвердіть email у своєму профілі");
      const { data: pendingApplication, error: pendingError } = await sb.from("partner_applications")
        .select("id,status").eq("applicant_user_id", user.id).in("status", ["new", "reviewing", "needs_info"]).limit(1).maybeSingle();
      if (pendingError) throw dbError(pendingError);
      if (pendingApplication) throw new HttpError(409, "У вас уже є партнерська заявка на розгляді. Перевірте її статус у партнерському кабінеті.");
      const submitted = body.details && typeof body.details === "object" && !Array.isArray(body.details) ? body.details : {};
      const details = {
        display_name: str(submitted.display_name, 160, "Назва партнера", true),
        description: str(submitted.description, 3000, "Опис"),
        website: str(submitted.website, 300, "Сайт"),
        location: str(submitted.location, 300, "Місто / адреса"),
      };
      const { data, error } = await sb.from("partner_applications").insert({
        applicant_user_id: user.id, partner_type: partnerType, applicant_name: applicantName,
        email, email_normalized: email, phone, phone_normalized: phone, submitted_data: details,
      }).select("id,partner_type,applicant_name,status,created_at").single();
      if (error) throw dbError(error);
      const notificationId = await createInAppNotification({
        recipient_user_id: user.id, notification_type: "partner_application_submitted",
        title: "Партнерську заявку надіслано",
        body: "Адміністратор перевірить заявку та повідомить про результат.",
        data: { application_id: data.id },
        dedupe_key: "partner-application-submitted:" + data.id,
      });
      await sendTrackedTelegramNotification(notificationId, user.id, "Вашу партнерську заявку на Masaj.pt надіслано. Адміністратор перевірить її та повідомить про результат.");
      await audit(user.telegram_id ?? null, "partner_application_submitted", data.id, { partner_type: partnerType });
      return { application: data };
    }

    case "GET /admin/partner-applications": {
      need(user, ["admin", "moderator"]);
      const status = q.get("status");
      let query = sb.from("partner_applications").select("id,applicant_user_id,partner_profile_id,partner_type,applicant_name,email,phone,submitted_data,status,admin_note,created_at,updated_at").order("created_at", { ascending: false }).limit(300);
      if (status && ["new", "reviewing", "needs_info", "approved", "rejected", "suspended"].includes(status)) query = query.eq("status", status);
      const { data, error } = await query;
      if (error) throw dbError(error);
      return { applications: data ?? [] };
    }

    case "GET /admin/partner-profiles": {
      need(user, ["admin"]);
      const [{ data: profiles, error: profileError }, { data: members, error: memberError }] = await Promise.all([
        sb.from("partner_profiles").select("id,partner_type,owner_user_id,display_name,description,phone,email,website,location,status,is_public,created_at,approved_at").order("created_at", { ascending: false }).limit(300),
        sb.from("partner_members").select("partner_profile_id,user_id,member_role,status,created_at").limit(2000),
      ]);
      if (profileError) throw dbError(profileError);
      if (memberError) throw dbError(memberError);
      const rows = (profiles ?? []).map(profile => {
        const team = (members ?? []).filter(member => member.partner_profile_id === profile.id);
        return { ...profile, team_count: team.filter(member => member.status === "active").length, owner_membership: team.find(member => member.user_id === profile.owner_user_id && member.member_role === "owner") ?? null };
      });
      return { profiles: rows };
    }

    case "POST /admin/partner/profile/type": {
      need(user, ["admin"]);
      const profileId = uuid(body.profile_id);
      const partnerType = str(body.partner_type, 40, "Тип партнера", true)!;
      if (!["specialist", "salon_spa_studio", "brand_supplier", "training_center"].includes(partnerType))
        throw bad("Оберіть коректний тип партнера");
      const { data: profile, error: profileError } = await sb.from("partner_profiles")
        .select("id,partner_type,status,display_name").eq("id", profileId).maybeSingle();
      if (profileError) throw dbError(profileError);
      if (!profile) throw new HttpError(404, "Партнерський профіль не знайдено");
      if (profile.partner_type !== partnerType) {
        const { count, error: linksError } = await sb.from("partner_team_specialists")
          .select("id", { count: "exact", head: true }).eq("partner_profile_id", profileId).in("status", ["pending", "active"]);
        if (linksError) throw dbError(linksError);
        if ((count ?? 0) > 0) throw new HttpError(409, "Спочатку обробіть або від’єднайте всі запрошення та спеціалістів команди");
        const { error } = await sb.from("partner_profiles").update({ partner_type: partnerType, updated_at: new Date().toISOString() }).eq("id", profileId);
        if (error) throw dbError(error);
      }
      await audit(user.telegram_id ?? null, "admin_partner_profile_type_changed", profileId, { from: profile.partner_type, to: partnerType });
      return { ok: true, partner_type: partnerType };
    }

    case "POST /admin/partner/owner-invitations": {
      need(user, ["admin"]);
      const profileId = uuid(body.profile_id);
      const ownerPhone = normalizePhone(String(body.phone ?? ""));
      if (!ownerPhone) throw bad("Вкажіть коректний номер телефону майбутнього власника");
      const { data: profile, error: profileError } = await sb.from("partner_profiles")
        .select("id,display_name,status").eq("id", profileId).maybeSingle();
      if (profileError) throw dbError(profileError);
      if (!profile || profile.status !== "approved") throw new HttpError(404, "Схвалений партнерський профіль не знайдено");
      const { error: cancelError } = await sb.from("partner_owner_claims")
        .update({ status: "cancelled" }).eq("partner_profile_id", profileId).eq("status", "pending");
      if (cancelError) throw dbError(cancelError);
      const bytes = crypto.getRandomValues(new Uint8Array(24));
      const claimToken = [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
      const claimHash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(claimToken));
      const claimTokenHash = [...new Uint8Array(claimHash)].map((b) => b.toString(16).padStart(2, "0")).join("");
      const expiresAt = new Date(Date.now() + 30 * 86400000).toISOString();
      const { data: claim, error: claimError } = await sb.from("partner_owner_claims").insert({
        partner_profile_id: profileId, created_by_user_id: user.id,
        phone_normalized: ownerPhone, token_hash: claimTokenHash, expires_at: expiresAt,
      }).select("id,expires_at").single();
      if (claimError) throw dbError(claimError);
      const inviteUrl = "https://t.me/Massaj_reestr_bot?start=partnerclaim_" + claimToken;
      await audit(user.telegram_id ?? null, "admin_partner_owner_invitation_created", claim.id, {
        partner_profile_id: profileId, phone_normalized: ownerPhone, expires_at: expiresAt,
      });
      return { ok: true, invite_url: inviteUrl, expires_at: claim.expires_at, profile_name: profile.display_name };
    }

    case "POST /admin/partner/profiles": {
      need(user, ["admin"]);
      const partnerType = str(body.partner_type, 30, "Тип партнера", true)!;
      if (!["specialist", "salon_spa_studio", "brand_supplier", "training_center"].includes(partnerType)) throw bad("Оберіть коректний тип партнера");
      const displayName = str(body.display_name, 160, "Назва партнера", true)!;
      const ownerPhone = body.owner_phone == null || body.owner_phone === "" ? null : normalizePhone(String(body.owner_phone));
      if (!ownerPhone) throw bad("Вкажіть коректний телефон майбутнього власника");
      const phone = body.phone == null || body.phone === "" ? ownerPhone : normalizePhone(String(body.phone));
      if (!phone) throw bad("Перевірте контактний телефон партнера");
      const contactEmail = body.contact_email == null || body.contact_email === "" ? null : str(body.contact_email, 254, "Контактний email")!.trim().toLowerCase();
      if (contactEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contactEmail)) throw bad("Вкажіть коректний контактний email");
      const bytes = crypto.getRandomValues(new Uint8Array(24));
      const claimToken = [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
      const claimHash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(claimToken));
      const claimTokenHash = [...new Uint8Array(claimHash)].map((b) => b.toString(16).padStart(2, "0")).join("");
      const { data: profile, error: profileError } = await sb.from("partner_profiles").insert({
        partner_type: partnerType, owner_user_id: user.id, display_name: displayName,
        phone, phone_normalized: phone, email: contactEmail, email_normalized: contactEmail,
        description: body.description == null || body.description === "" ? null : str(body.description, 2000, "Опис"),
        website: body.website == null || body.website === "" ? null : str(body.website, 500, "Сайт"),
        location: body.location == null || body.location === "" ? null : str(body.location, 300, "Місце розташування"),
        status: "approved", is_public: false, approved_at: new Date().toISOString(), approved_by_user_id: user.id,
      }).select("id,display_name,partner_type,status").single();
      if (profileError) throw dbError(profileError);
      const { error: memberError } = await sb.from("partner_members").insert({
        partner_profile_id: profile.id, user_id: user.id, member_role: "owner", status: "active",
        invited_by_user_id: user.id, accepted_at: new Date().toISOString(),
      });
      if (memberError) { await sb.from("partner_profiles").delete().eq("id", profile.id); throw dbError(memberError); }
      const { data: referral, error: referralError } = await sb.from("partner_referral_codes").insert({
        partner_profile_id: profile.id, code: newReferralCode(), created_by_user_id: user.id,
      }).select("code").single();
      if (referralError) {
        await sb.from("partner_members").delete().eq("partner_profile_id", profile.id);
        await sb.from("partner_profiles").delete().eq("id", profile.id);
        throw dbError(referralError);
      }
      const { error: claimError } = await sb.from("partner_owner_claims").insert({
        partner_profile_id: profile.id, created_by_user_id: user.id,
        phone_normalized: ownerPhone, token_hash: claimTokenHash,
        expires_at: new Date(Date.now() + 30 * 86400000).toISOString(),
      });
      if (claimError) {
        await sb.from("partner_referral_codes").delete().eq("partner_profile_id", profile.id);
        await sb.from("partner_members").delete().eq("partner_profile_id", profile.id);
        await sb.from("partner_profiles").delete().eq("id", profile.id);
        throw dbError(claimError);
      }
      const inviteUrl = "https://t.me/Massaj_reestr_bot?start=partnerclaim_" + claimToken;
      await audit(user.telegram_id ?? null, "admin_partner_profile_created_pending_owner", profile.id, { owner_phone: ownerPhone, partner_type: partnerType });
      return { profile, referral_code: referral.code, referral_url: "https://masaj-pt.pages.dev/?ref=" + referral.code, invite_url: inviteUrl, owner_registered: false, owner_claim_pending: true };
    }

    case "POST /admin/partner/referrals/create": {
      need(user, ["admin"]);
      const profileId = uuid(body.profile_id);
      const { data: profile, error: profileError } = await sb.from("partner_profiles").select("id,status").eq("id", profileId).maybeSingle();
      if (profileError) throw dbError(profileError);
      if (!profile || profile.status !== "approved") throw new HttpError(404, "Схвалений партнерський профіль не знайдено");
      const { data: existing, error: existingError } = await sb.from("partner_referral_codes").select("code").eq("partner_profile_id", profileId).eq("is_active", true).maybeSingle();
      if (existingError) throw dbError(existingError);
      if (existing?.code) return { code: existing.code, url: "https://masaj-pt.pages.dev/?ref=" + existing.code, already_exists: true };
      const { data: referral, error } = await sb.from("partner_referral_codes").insert({
        partner_profile_id: profileId, code: newReferralCode(), created_by_user_id: user.id,
      }).select("code").single();
      if (error) throw dbError(error);
      await audit(user.telegram_id ?? null, "admin_partner_referral_created", profileId, {});
      return { code: referral.code, url: "https://masaj-pt.pages.dev/?ref=" + referral.code, already_exists: false };
    }

    case "POST /admin/partner/invitations": {
      need(user, ["admin"]);
      const profileId = uuid(body.profile_id);
      const inviteRole = body.invite_role === "owner" ? "owner" : "member";
      const targetEmail = body.email == null || body.email === "" ? null : str(body.email, 254, "Email запрошеної людини", true)!.trim().toLowerCase();
      const targetPhone = body.phone == null || body.phone === "" ? null : normalizePhone(String(body.phone));
      if ((!targetEmail && !targetPhone) || (targetEmail && targetPhone)) throw bad("Вкажіть або email, або підтверджений номер телефону");
      if (targetEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(targetEmail)) throw bad("Вкажіть коректний email людини");
      if (body.phone && !targetPhone) throw bad("Вкажіть коректний номер телефону");
      if (inviteRole === "owner" && targetPhone) throw bad("Для запрошення нового власника за телефоном використайте дію «Запросити нового власника»");
      const { data: profile, error: profileError } = await sb.from("partner_profiles")
        .select("id,display_name,status,owner_user_id,partner_type").eq("id", profileId).maybeSingle();
      if (profileError) throw dbError(profileError);
      if (!profile || profile.status !== "approved") throw new HttpError(404, "Схвалений партнерський профіль не знайдено");
      if (profile.owner_user_id === user.id) throw bad("Ви не можете запросити себе");
      if (inviteRole === "member" && profile.partner_type !== "salon_spa_studio") throw new HttpError(403, "Запрошувати учасників можна лише до команд салонів, SPA та студій");
      const bytes = crypto.getRandomValues(new Uint8Array(32));
      const token = [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
      const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
      const tokenHash = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
      const { data: invitation, error: inviteError } = await sb.from("partner_invitations").insert({
        partner_profile_id: profileId, invited_by_user_id: user.id, invite_method: targetPhone ? "phone" : "link",
        token_hash: tokenHash,
        ...(targetPhone ? { target_phone_normalized: targetPhone } : inviteRole === "owner" ? { admin_target_email: targetEmail } : { target_email_normalized: targetEmail }),
        expires_at: new Date(Date.now() + 7 * 86400000).toISOString(),
      }).select("id,partner_profile_id,invite_method,status,expires_at,created_at").single();
      if (inviteError) throw dbError(inviteError);
      const inviteUrl = "https://masaj-pt.pages.dev/#partner_invite=" + token;
      let targetUser: Any = null;
      if (targetPhone) {
        const { data, error: targetError } = await sb.from("users").select("id,telegram_id,phone").eq("phone", targetPhone).not("phone_verified_at", "is", null).maybeSingle();
        if (targetError) throw dbError(targetError);
        targetUser = data;
      } else {
        const { data, error: targetError } = await sb.from("users").select("id,telegram_id").eq("email", targetEmail).maybeSingle();
        if (targetError) throw dbError(targetError);
        targetUser = data;
      }
      let notificationCreated = false, telegramSent = false;
      if (targetUser?.id) {
        const notificationId = await createInAppNotification({
          recipient_user_id: targetUser.id, notification_type: "partner_invitation",
          title: inviteRole === "owner" ? "Запрошення стати власником партнера" : "Запрошення до партнерської команди",
          body: inviteRole === "owner"
            ? "Адміністратор запросив вас стати власником партнерського профілю «" + profile.display_name + "». Після прийняття право власності перейде до вас."
            : "Адміністратор запросив вас стати учасником команди «" + profile.display_name + "». Відкрийте персональне посилання, щоб прийняти запрошення.",
          data: { invitation_id: invitation.id, partner_profile_id: profileId, invite_url: inviteUrl },
          dedupe_key: "partner-invitation:" + invitation.id,
        });
        notificationCreated = !!notificationId;
        telegramSent = await sendTrackedTelegramNotification(notificationId, targetUser.id,
          (inviteRole === "owner" ? "Адміністратор запросив вас стати власником партнерського профілю «" : "Адміністратор запросив вас до команди «") + profile.display_name + "». Посилання для прийняття запрошення (діє 7 днів):\n" + inviteUrl,
          { inline_keyboard: [[{ text: "Прийняти запрошення", web_app: { url: inviteUrl } }]] });
      }
      await audit(user.telegram_id ?? null, "admin_partner_invitation_created", invitation.id, { partner_profile_id: profileId, target_email: targetEmail, target_phone: targetPhone, invite_role: inviteRole, target_account_found: !!targetUser?.id, telegram_sent: telegramSent });
      return { invitation, invite_role: inviteRole, invite_url: inviteUrl, target_account_found: !!targetUser?.id, notification_created: notificationCreated, telegram_sent: telegramSent };
    }

    case "POST /admin/partner-application/review": {
      need(user, ["admin", "moderator"]);
      const id = uuid(body.id);
      const decision = str(body.status, 20, "Статус", true)!;
      if (!["reviewing", "needs_info", "approved", "rejected", "suspended"].includes(decision)) throw bad("Некоректне рішення");
      const note = str(body.admin_note, 2000, "Коментар");
      const { data: application, error: loadError } = await sb.from("partner_applications").select("*").eq("id", id).maybeSingle();
      if (loadError) throw dbError(loadError);
      if (!application) throw new HttpError(404, "Заявку не знайдено");
      if (application.status === "approved" || application.status === "rejected") throw new HttpError(409, "Цю заявку вже остаточно розглянуто");
      let profileId = application.partner_profile_id;
      if (decision === "approved") {
        const d = application.submitted_data ?? {};
        const { data: profile, error: profileError } = await sb.from("partner_profiles").insert({
          partner_type: application.partner_type, owner_user_id: application.applicant_user_id,
          display_name: d.display_name || application.applicant_name, description: d.description ?? null,
          phone: application.phone, phone_normalized: application.phone_normalized,
          email: application.email, email_normalized: application.email_normalized,
          website: d.website ?? null, location: d.location ?? null,
          status: "approved", is_public: false, approved_at: new Date().toISOString(), approved_by_user_id: user.id,
        }).select("id").single();
        if (profileError) throw dbError(profileError);
        profileId = profile.id;
        const { error: referralCodeError } = await sb.from("partner_referral_codes").insert({ partner_profile_id: profileId, code: newReferralCode(), created_by_user_id: user.id });
        if (referralCodeError) throw dbError(referralCodeError);
        const { error: memberError } = await sb.from("partner_members").insert({
          partner_profile_id: profileId, user_id: application.applicant_user_id,
          member_role: "owner", status: "active", invited_by_user_id: user.id, accepted_at: new Date().toISOString(),
        });
        if (memberError) throw dbError(memberError);
        const { error: partnerRoleError } = await sb.from("users").update({ role: "partner" }).eq("id", application.applicant_user_id).eq("role", "patient");
        if (partnerRoleError) throw dbError(partnerRoleError);
      }
      const { data: updated, error } = await sb.from("partner_applications").update({
        status: decision, admin_note: note, reviewed_by_user_id: user.id,
        reviewed_at: new Date().toISOString(), partner_profile_id: profileId,
      }).eq("id", id).select("id,status,partner_profile_id,admin_note,reviewed_at").single();
      if (error) throw dbError(error);
      const reviewTitle = decision === "approved" ? "Партнерську заявку схвалено" : decision === "rejected" ? "Партнерську заявку відхилено" : decision === "needs_info" ? "Потрібна інформація до заявки" : "Оновлено статус партнерської заявки";
      const reviewBody = note || (decision === "approved" ? "Ваш партнерський профіль створено. Наразі він приватний." : "Перевірте статус вашої партнерської заявки.");
      const reviewNotificationId = await createInAppNotification({
        recipient_user_id: application.applicant_user_id,
        notification_type: "partner_application_" + decision,
        title: reviewTitle, body: reviewBody,
        data: { application_id: id, partner_profile_id: profileId },
        dedupe_key: "partner-application-review:" + id + ":" + decision,
      });
      await sendTrackedTelegramNotification(reviewNotificationId, application.applicant_user_id, reviewTitle + ". " + reviewBody);
      await audit(user.telegram_id ?? null, "partner_application_" + decision, id, { partner_profile_id: profileId });
      return { application: updated };
    }

    case "GET /partner/training": {
      const profileId = uuid(q.get("profile_id"));
      const { data: profile, error: profileError } = await sb.from("partner_profiles").select("id,partner_type,display_name,status").eq("id",profileId).maybeSingle();
      if (profileError) throw dbError(profileError);
      if (!profile || profile.partner_type !== "training_center" || profile.status !== "approved") throw new HttpError(404,"Навчальний центр не знайдено");
      const { data: membership, error: memberError } = await sb.from("partner_members").select("member_role,status").eq("partner_profile_id",profileId).eq("user_id",user.id).eq("status","active").maybeSingle();
      if (memberError) throw dbError(memberError);
      const { data: instructor, error: instructorError } = await sb.from("training_center_instructors").select("id,full_name").eq("partner_profile_id",profileId).eq("user_id",user.id).eq("is_active",true).maybeSingle();
      if (instructorError) throw dbError(instructorError);
      const canManage = ["owner","manager"].includes(membership?.member_role);
      if (!canManage && !instructor) throw new HttpError(403,"Немає доступу до навчального центру");
      let courseQuery = sb.from("training_courses").select("id,partner_profile_id,instructor_id,title,description,curriculum,duration_label,price,status,created_at,updated_at").eq("partner_profile_id",profileId).order("created_at",{ascending:false});
      if (!canManage && instructor) courseQuery = courseQuery.eq("instructor_id",instructor.id);
      const { data: courses, error: courseError } = await courseQuery;
      if (courseError) throw dbError(courseError);
      const courseIds = (courses ?? []).map((course: Any) => course.id);
      const instructorQuery = canManage
        ? sb.from("training_center_instructors").select("id,full_name,bio,credentials,phone,user_id,is_active,invite_status,invite_expires_at").eq("partner_profile_id",profileId).order("created_at")
        : sb.from("training_center_instructors").select("id,full_name,bio,credentials,is_active").eq("id",instructor!.id);
      const [instructorRows, sessionRows, enrollmentRows] = await Promise.all([
        instructorQuery,
        courseIds.length ? sb.from("training_course_sessions").select("id,course_id,starts_at,ends_at,location,delivery_mode,capacity,status").in("course_id",courseIds).order("starts_at") : Promise.resolve({data:[],error:null}),
        courseIds.length ? sb.from("training_course_enrollments").select("id,course_id,session_id,user_id,full_name,phone,status,certificate_status,certificate_number,certificate_issued_at,admin_note,created_at").in("course_id",courseIds).order("created_at",{ascending:false}).limit(500) : Promise.resolve({data:[],error:null}),
      ]);
      if (instructorRows.error) throw dbError(instructorRows.error);
      if (sessionRows.error) throw dbError(sessionRows.error);
      if (enrollmentRows.error) throw dbError(enrollmentRows.error);
      return { profile, my_role: membership?.member_role ?? "instructor", my_instructor_id: instructor?.id ?? null, can_manage: canManage, instructors: instructorRows.data ?? [], courses: courses ?? [], sessions: sessionRows.data ?? [], enrollments: enrollmentRows.data ?? [] };
    }

    case "POST /partner/training/course": {
      const profileId = uuid(body.profile_id);
      const { data: access, error: accessError } = await sb.from("partner_members").select("member_role,status").eq("partner_profile_id",profileId).eq("user_id",user.id).eq("status","active").maybeSingle();
      if (accessError) throw dbError(accessError);
      if (!access || !["owner","manager"].includes(access.member_role)) throw new HttpError(403,"Керувати курсами може лише власник або менеджер навчального центру");
      const { data: profile, error: profileError } = await sb.from("partner_profiles").select("partner_type,status").eq("id",profileId).maybeSingle();
      if (profileError) throw dbError(profileError);
      if (profile?.partner_type !== "training_center" || profile.status !== "approved") throw new HttpError(403,"Ця дія доступна лише схваленому навчальному центру");
      const title = str(body.title,180,"Назва курсу",true)!;
      const price = Number(body.price ?? 0);
      if (!Number.isFinite(price) || price < 0 || price > 10000000) throw bad("Вкажіть коректну вартість курсу");
      const instructorId = body.instructor_id ? uuid(body.instructor_id) : null;
      if (instructorId) {
        const { data: instructor, error } = await sb.from("training_center_instructors").select("id").eq("id",instructorId).eq("partner_profile_id",profileId).eq("is_active",true).maybeSingle();
        if (error) throw dbError(error);
        if (!instructor) throw bad("Оберіть активного викладача цього центру");
      }
      const patch = { title, description: str(body.description,4000,"Опис"), curriculum: str(body.curriculum,8000,"Програма навчання"), duration_label: str(body.duration_label,120,"Тривалість"), price, instructor_id: instructorId, updated_at: new Date().toISOString() };
      let result;
      if (body.course_id) {
        const courseId = uuid(body.course_id);
        const { data, error } = await sb.from("training_courses").update(patch).eq("id",courseId).eq("partner_profile_id",profileId).select("*").single();
        if (error) throw dbError(error);
        result = data;
      } else {
        const { data, error } = await sb.from("training_courses").insert({ ...patch, partner_profile_id:profileId, created_by_user_id:user.id }).select("*").single();
        if (error) throw dbError(error);
        result = data;
      }
      await audit(user.telegram_id ?? null,"training_course_saved",result.id,{profile_id:profileId});
      return { course: result };
    }

    case "POST /partner/training/course/status": {
      const courseId = uuid(body.course_id), status = str(body.status,20,"Статус курсу",true)!;
      if (!["draft","published","archived"].includes(status)) throw bad("Некоректний статус курсу");
      const { data: course, error: courseError } = await sb.from("training_courses").select("id,partner_profile_id").eq("id",courseId).maybeSingle();
      if (courseError) throw dbError(courseError);
      if (!course) throw new HttpError(404,"Курс не знайдено");
      await requireApprovedTrainingCenter(course.partner_profile_id);
      const { data: access, error: accessError } = await sb.from("partner_members").select("member_role,status").eq("partner_profile_id",course.partner_profile_id).eq("user_id",user.id).eq("status","active").maybeSingle();
      if (accessError) throw dbError(accessError);
      if (!access || !["owner","manager"].includes(access.member_role)) throw new HttpError(403,"Змінювати статус курсу може лише власник або менеджер");
      if (status === "published") {
        const { count, error } = await sb.from("training_course_sessions").select("id",{count:"exact",head:true}).eq("course_id",courseId).eq("status","scheduled").gt("starts_at",new Date().toISOString());
        if (error) throw dbError(error);
        if (!count) throw new HttpError(409,"Додайте хоча б одну майбутню групу з розкладом перед публікацією курсу");
      }
      const { data, error } = await sb.from("training_courses").update({status,updated_at:new Date().toISOString()}).eq("id",courseId).select("id,status").single();
      if (error) throw dbError(error);
      return { course:data };
    }

    case "POST /partner/training/instructor": {
      const profileId = uuid(body.profile_id);
      const { data: access, error: accessError } = await sb.from("partner_members").select("member_role,status").eq("partner_profile_id",profileId).eq("user_id",user.id).eq("status","active").maybeSingle();
      if (accessError) throw dbError(accessError);
      if (!access || !["owner","manager"].includes(access.member_role)) throw new HttpError(403,"Додавати викладачів може лише власник або менеджер");
      const { data: profile, error: profileError } = await sb.from("partner_profiles").select("partner_type,status").eq("id",profileId).maybeSingle();
      if (profileError) throw dbError(profileError);
      if (profile?.partner_type !== "training_center" || profile.status !== "approved") throw new HttpError(403,"Ця дія доступна лише навчальному центру");
      const fullName = str(body.full_name,160,"Ім’я викладача",true)!;
      const phone = normalizePhone(str(body.phone,30,"Телефон викладача",true)!);
      if (!phone) throw bad("Вкажіть коректний номер телефону викладача");
      const { data: targetUser, error: userError } = await sb.from("users").select("id,telegram_id").eq("phone",phone).not("phone_verified_at","is",null).maybeSingle();
      if (userError) throw dbError(userError);
      const tokenBytes = crypto.getRandomValues(new Uint8Array(24));
      const token = [...tokenBytes].map((b)=>b.toString(16).padStart(2,"0")).join("");
      const digest = await crypto.subtle.digest("SHA-256",new TextEncoder().encode(token));
      const tokenHash = [...new Uint8Array(digest)].map((b)=>b.toString(16).padStart(2,"0")).join("");
      const instructorPayload = { partner_profile_id:profileId, user_id:targetUser?.id ?? null, full_name:fullName, phone, phone_normalized:phone, bio:str(body.bio,2000,"Про викладача"), credentials:str(body.credentials,2000,"Кваліфікація"), is_active:true, created_by_user_id:user.id, invite_token_hash:targetUser?.id ? null : tokenHash, invite_status:targetUser?.id ? "accepted" : "pending", invite_expires_at:targetUser?.id ? null : new Date(Date.now()+7*86400000).toISOString(), updated_at:new Date().toISOString() };
      let instructor;
      if (body.instructor_id) {
        const { data, error } = await sb.from("training_center_instructors").update(instructorPayload).eq("id",uuid(body.instructor_id)).eq("partner_profile_id",profileId).select("*").single();
        if (error) throw dbError(error);
        instructor = data;
      } else {
        const { data, error } = await sb.from("training_center_instructors").insert(instructorPayload).select("*").single();
        if (error) throw dbError(error);
        instructor = data;
      }
      if (targetUser?.id) {
        const { data: existingMembership, error: existingError } = await sb.from("partner_members").select("id,status").eq("partner_profile_id",profileId).eq("user_id",targetUser.id).maybeSingle();
        if (existingError) throw dbError(existingError);
        if (!existingMembership) {
          const { error } = await sb.from("partner_members").insert({partner_profile_id:profileId,user_id:targetUser.id,member_role:"member",status:"active",invited_by_user_id:user.id,accepted_at:new Date().toISOString(),membership_source:"admin"});
          if (error) throw dbError(error);
        } else if (existingMembership.status !== "active") {
          const { error } = await sb.from("partner_members").update({status:"active",member_role:"member",invited_by_user_id:user.id,accepted_at:new Date().toISOString()}).eq("id",existingMembership.id);
          if (error) throw dbError(error);
        }
        // Promote patients so the assigned instructor can open the partner/training workspace.
        // Existing specialist/admin roles are deliberately preserved.
        const { error: instructorRoleError } = await sb.from("users").update({role:"partner"}).eq("id",targetUser.id).eq("role","patient");
        if (instructorRoleError) throw dbError(instructorRoleError);
      }
      const inviteUrl = targetUser?.id ? null : "https://masaj-pt.pages.dev/#training_invite=" + token;
      if (targetUser?.id) {
        const instructorNoticeId = await createInAppNotification({
          recipient_user_id: targetUser.id, notification_type: "training_instructor_added",
          title: "Вас додано до навчального центру",
          body: "Навчальний центр призначив вас викладачем. Відкрийте кабінет, щоб переглянути курси та групи.",
          data: { instructor_id: instructor.id, partner_profile_id: profileId },
          dedupe_key: "training-instructor-added:" + instructor.id,
        });
        await sendTrackedTelegramNotification(instructorNoticeId, targetUser.id, "Вас додано викладачем до навчального центру на Masaj.pt. Відкрийте кабінет, щоб переглянути свої курси та групи.");
      }
      await audit(user.telegram_id ?? null,"training_instructor_saved",instructor.id,{profile_id:profileId,linked_user:!!targetUser?.id});
      return { instructor, invite_url:inviteUrl, linked_account:!!targetUser?.id };
    }

    case "POST /partner/training/instructors/accept": {
      const token = str(body.token,64,"Токен запрошення",true)!;
      if (!/^[a-f0-9]{48}$/i.test(token)) throw bad("Посилання викладача некоректне");
      const digest = await crypto.subtle.digest("SHA-256",new TextEncoder().encode(token));
      const hash = [...new Uint8Array(digest)].map((b)=>b.toString(16).padStart(2,"0")).join("");
      const { data: instructor, error } = await sb.from("training_center_instructors").select("id,partner_profile_id,phone_normalized,invite_status,invite_expires_at,partner_profiles(partner_type,status)").eq("invite_token_hash",hash).maybeSingle();
      if (error) throw dbError(error);
      if (!instructor || instructor.invite_status !== "pending" || !instructor.invite_expires_at || new Date(instructor.invite_expires_at).getTime() < Date.now()) throw new HttpError(404,"Запрошення викладача не знайдено або воно вже не діє");
      const phone = normalizePhone(user.phone || "");
      if (!user.phone_verified_at || !phone || phone !== instructor.phone_normalized) throw new HttpError(403,"Увійдіть у Masaj.pt та підтвердіть саме той номер телефону, на який надійшло запрошення");
      const profile = Array.isArray(instructor.partner_profiles) ? instructor.partner_profiles[0] : instructor.partner_profiles;
      if (profile?.partner_type !== "training_center" || profile.status !== "approved") throw new HttpError(403,"Навчальний центр недоступний");
      const { data: claimedInvite, error: updateError } = await sb.from("training_center_instructors").update({user_id:user.id,invite_status:"accepted",invite_token_hash:null,invite_expires_at:null,updated_at:new Date().toISOString()}).eq("id",instructor.id).eq("invite_token_hash",hash).eq("invite_status","pending").select("id").maybeSingle();
      if (updateError) throw dbError(updateError);
      if (!claimedInvite) throw new HttpError(409,"Це запрошення вже було використано");
      const { data: membership, error: membershipError } = await sb.from("partner_members").select("id,status").eq("partner_profile_id",instructor.partner_profile_id).eq("user_id",user.id).maybeSingle();
      if (membershipError) throw dbError(membershipError);
      if (!membership) {
        const { error: insertError } = await sb.from("partner_members").insert({partner_profile_id:instructor.partner_profile_id,user_id:user.id,member_role:"member",status:"active",invited_by_user_id:user.id,accepted_at:new Date().toISOString(),membership_source:"admin"});
        if (insertError) throw dbError(insertError);
      } else if (membership.status !== "active") {
        const { error: activateError } = await sb.from("partner_members").update({status:"active",member_role:"member",accepted_at:new Date().toISOString()}).eq("id",membership.id);
        if (activateError) throw dbError(activateError);
      }
      // Promote patients so they can access the instructor cabinet; retain specialist/admin roles.
      const { error: instructorRoleError } = await sb.from("users").update({role:"partner"}).eq("id",user.id).eq("role","patient");
      if (instructorRoleError) throw dbError(instructorRoleError);
      return { ok:true, profile_id:instructor.partner_profile_id };
    }

    case "POST /partner/training/session": {
      const profileId = uuid(body.profile_id), courseId = uuid(body.course_id);
      const { data: access, error: accessError } = await sb.from("partner_members").select("member_role,status").eq("partner_profile_id",profileId).eq("user_id",user.id).eq("status","active").maybeSingle();
      if (accessError) throw dbError(accessError);
      if (!access || !["owner","manager"].includes(access.member_role)) throw new HttpError(403,"Керувати групами може лише власник або менеджер");
      const { data: course, error: courseError } = await sb.from("training_courses").select("id").eq("id",courseId).eq("partner_profile_id",profileId).maybeSingle();
      if (courseError) throw dbError(courseError);
      if (!course) throw new HttpError(404,"Курс не знайдено");
      await requireApprovedTrainingCenter(profileId);
      const startsDate = new Date(String(body.starts_at ?? "")), endsDate = new Date(String(body.ends_at ?? ""));
      if (!Number.isFinite(startsDate.getTime()) || !Number.isFinite(endsDate.getTime()) || endsDate <= startsDate) throw bad("Перевірте дати та час групи");
      const startsAt = startsDate.toISOString(), endsAt = endsDate.toISOString();
      const capacity = Number(body.capacity ?? 10);
      if (!Number.isInteger(capacity) || capacity < 1 || capacity > 1000) throw bad("Некоректна кількість місць");
      const mode = body.delivery_mode === "online" || body.delivery_mode === "hybrid" ? body.delivery_mode : "offline";
      const patch = { starts_at:startsAt,ends_at:endsAt,location:str(body.location,300,"Місце проведення"),delivery_mode:mode,capacity,status:"scheduled",updated_at:new Date().toISOString() };
      let session;
      if (body.session_id) {
        const sessionId = uuid(body.session_id);
        const { count, error: enrolledError } = await sb.from("training_course_enrollments").select("id",{count:"exact",head:true}).eq("session_id",sessionId).in("status",["new","approved"]);
        if (enrolledError) throw dbError(enrolledError);
        if (capacity < (count ?? 0)) throw new HttpError(409,"Не можна зменшити кількість місць нижче вже поданих або підтверджених заявок");
        const { data, error } = await sb.from("training_course_sessions").update(patch).eq("id",sessionId).eq("course_id",courseId).select("*").single();
        if (error) throw dbError(error);
        session = data;
      } else {
        const { data, error } = await sb.from("training_course_sessions").insert({...patch,course_id:courseId}).select("*").single();
        if (error) throw dbError(error);
        session = data;
      }
      return { session };
    }

    case "POST /partner/training/enrollment/review": {
      const enrollmentId = uuid(body.enrollment_id), decision = str(body.status,20,"Статус заявки",true)!;
      if (!["approved","rejected"].includes(decision)) throw bad("Оберіть схвалити або відхилити заявку");
      const { data: enrollment, error: enrollmentError } = await sb.from("training_course_enrollments").select("id,course_id,session_id,user_id,status").eq("id",enrollmentId).maybeSingle();
      if (enrollmentError) throw dbError(enrollmentError);
      if (!enrollment) throw new HttpError(404,"Заявку на курс не знайдено");
      const { data: course, error: courseError } = await sb.from("training_courses").select("id,partner_profile_id,instructor_id").eq("id",enrollment.course_id).maybeSingle();
      if (courseError) throw dbError(courseError);
      if (!course) throw new HttpError(404,"Курс не знайдено");
      await requireApprovedTrainingCenter(course.partner_profile_id);
      const { data: access, error: accessError } = await sb.from("partner_members").select("member_role,status").eq("partner_profile_id",course.partner_profile_id).eq("user_id",user.id).eq("status","active").maybeSingle();
      if (accessError) throw dbError(accessError);
      const { data: instructor, error: instructorError } = await sb.from("training_center_instructors").select("id").eq("id",course.instructor_id).eq("user_id",user.id).eq("is_active",true).maybeSingle();
      if (instructorError) throw dbError(instructorError);
      if (!(["owner","manager"].includes(access?.member_role)) && !instructor) throw new HttpError(403,"Переглядати заявки цього курсу може лише керівник або призначений викладач");
      if (decision === "approved" && enrollment.session_id) {
        const { data: session, error: sessionError } = await sb.from("training_course_sessions").select("capacity").eq("id",enrollment.session_id).maybeSingle();
        if (sessionError) throw dbError(sessionError);
        const { count, error: countError } = await sb.from("training_course_enrollments").select("id",{count:"exact",head:true}).eq("session_id",enrollment.session_id).in("status",["new","approved"]).neq("id",enrollmentId);
        if (countError) throw dbError(countError);
        if ((count ?? 0) >= Number(session?.capacity ?? 0)) throw new HttpError(409,"У цій групі вже немає вільних місць");
      }
      const certificateNumber = body.certificate_number == null ? null : str(body.certificate_number,100,"Номер сертифіката");
      const issueCertificate = body.issue_certificate === true;
      if (issueCertificate && decision !== "approved") throw bad("Сертифікат можна видати лише зарахованому слухачу");
      const patch = { status:decision, admin_note:str(body.admin_note,2000,"Коментар"), certificate_status:issueCertificate?"issued":"not_issued", certificate_number:issueCertificate?(certificateNumber || ("MASAJ-"+new Date().getFullYear()+"-"+enrollmentId.slice(0,8).toUpperCase())):null, certificate_issued_at:issueCertificate?new Date().toISOString():null, updated_at:new Date().toISOString() };
      const { data, error } = await sb.from("training_course_enrollments").update(patch).eq("id",enrollmentId).select("*").single();
      if (error) throw dbError(error);
      const enrollmentTitle = decision==="approved"?"Вас зараховано на навчання":"Заявку на навчання відхилено";
      const enrollmentBody = decision==="approved"?"Навчальний центр підтвердив вашу участь у курсі.":"Навчальний центр оновив статус вашої заявки.";
      const enrollmentNoticeId = await createInAppNotification({recipient_user_id:enrollment.user_id,notification_type:"training_enrollment_"+decision,title:enrollmentTitle,body:enrollmentBody,data:{enrollment_id:enrollmentId,course_id:course.id,certificate_issued:issueCertificate},dedupe_key:"training-enrollment-review:"+enrollmentId+":"+decision+":"+String(issueCertificate)});
      await sendTrackedTelegramNotification(enrollmentNoticeId, enrollment.user_id, enrollmentTitle + ". " + enrollmentBody);
      await audit(user.telegram_id ?? null,"training_enrollment_"+decision,enrollmentId,{course_id:course.id,certificate_issued:issueCertificate});
      return { enrollment:data };
    }

    case "POST /training/enroll": {
      if (["admin","moderator"].includes(user.role)) throw new HttpError(403,"Адміністраторські акаунти не можуть подавати заявки слухачів");
      const courseId = uuid(body.course_id), sessionId = uuid(body.session_id);
      const { data: course, error: courseError } = await sb.from("training_courses").select("id,partner_profile_id,title,status,price,partner_profiles(owner_user_id,display_name)").eq("id",courseId).maybeSingle();
      if (courseError) throw dbError(courseError);
      if (!course || course.status !== "published") throw new HttpError(404,"Курс зараз недоступний для запису");
      const { data: session, error: sessionError } = await sb.from("training_course_sessions").select("id,capacity,status,starts_at").eq("id",sessionId).eq("course_id",courseId).maybeSingle();
      if (sessionError) throw dbError(sessionError);
      if (!session || session.status !== "scheduled" || new Date(session.starts_at).getTime() <= Date.now()) throw new HttpError(404,"Ця група вже недоступна");
      const { count, error: countError } = await sb.from("training_course_enrollments").select("id",{count:"exact",head:true}).eq("session_id",sessionId).in("status",["new","approved"]);
      if (countError) throw dbError(countError);
      if ((count ?? 0) >= Number(session.capacity)) throw new HttpError(409,"У цій групі вже немає вільних місць");
      const fullName = str(body.full_name ?? user.full_name,160,"ПІБ",true)!;
      const phone = normalizePhone(str(body.phone ?? user.phone,30,"Телефон",true)!);
      if (!phone) throw bad("Додайте та підтвердіть номер телефону у своєму профілі");
      const { data: existing, error: existingError } = await sb.from("training_course_enrollments").select("id,status").eq("course_id",courseId).eq("session_id",sessionId).eq("user_id",user.id).neq("status","cancelled").maybeSingle();
      if (existingError) throw dbError(existingError);
      if (existing) throw new HttpError(409,"Ви вже подали заявку на цю групу");
      const { data: reserved, error } = await sb.rpc("reserve_training_course_enrollment",{p_course_id:courseId,p_session_id:sessionId,p_user_id:user.id,p_full_name:fullName,p_phone:phone});
      if (error) {
        const message = String(error.message ?? "");
        if (message.includes("No available places")) throw new HttpError(409,"У цій групі вже немає вільних місць");
        if (message.includes("Already enrolled")) throw new HttpError(409,"Ви вже подали заявку на цю групу");
        if (message.includes("no longer available")) throw new HttpError(404,"Ця група вже недоступна");
        throw dbError(error);
      }
      const data = Array.isArray(reserved) ? reserved[0] : reserved;
      if (!data?.id) throw new HttpError(409,"Не вдалося зарезервувати місце в групі");
      const center = Array.isArray(course.partner_profiles) ? course.partner_profiles[0] : course.partner_profiles;
      if (center?.owner_user_id) {
        const ownerNoticeId = await createInAppNotification({recipient_user_id:center.owner_user_id,notification_type:"training_enrollment_new",title:"Нова заявка на навчання",body:"Надійшла нова заявка на курс «"+course.title+"». Перегляньте її в кабінеті навчального центру.",data:{enrollment_id:data.id,course_id:courseId},dedupe_key:"training-enrollment:"+data.id});
        await sendTrackedTelegramNotification(ownerNoticeId, center.owner_user_id, "Нова заявка на навчання: курс «"+course.title+"». Перегляньте її в кабінеті навчального центру.");
      }
      await audit(user.telegram_id ?? null,"training_course_enrollment_created",data.id,{course_id:courseId,session_id:sessionId});
      return { enrollment:data };
    }

    case "GET /partner/brand/products": {
      const profileId = uuid(q.get("profile_id"));
      await requireBrandManager(user, profileId);
      const { data, error } = await sb.from("partner_brand_products")
        .select("id,partner_profile_id,name,description,category,price,currency,image_url,product_url,availability,is_active,created_at,updated_at")
        .eq("partner_profile_id", profileId).order("created_at", { ascending: false }).limit(200);
      if (error) throw dbError(error);
      return { profile_id: profileId, products: data ?? [] };
    }

    case "POST /partner/brand/product": {
      const profileId = uuid(body.profile_id);
      await requireBrandManager(user, profileId);
      const name = str(body.name, 160, "Назва товару", true)!;
      if (name.length < 2) throw bad("Назва товару має містити щонайменше 2 символи");
      const description = str(body.description, 1500, "Опис");
      const category = str(body.category, 100, "Категорія");
      const price = Number(body.price ?? 0);
      if (!Number.isFinite(price) || price < 0 || price > 100000000) throw bad("Некоректна ціна товару");
      const currency = str(body.currency ?? "UAH", 3, "Валюта", true)!;
      if (!["UAH", "EUR", "USD"].includes(currency)) throw bad("Оберіть UAH, EUR або USD");
      const imageUrl = str(body.image_url, 1000, "Посилання на фото");
      const productUrl = str(body.product_url, 1000, "Посилання на товар");
      for (const [value, label] of [[imageUrl, "Фото"], [productUrl, "Товар"]] as const) {
        if (value && !/^https?:\/\//i.test(value)) throw bad(`Посилання «${label}» має починатися з https:// або http://`);
      }
      const availability = str(body.availability ?? "in_stock", 30, "Наявність", true)!;
      if (!["in_stock", "on_order", "out_of_stock"].includes(availability)) throw bad("Оберіть коректний статус наявності");
      const productId = body.product_id ? uuid(body.product_id) : null;
      const payload = { name, description, category, price, currency, image_url: imageUrl, product_url: productUrl, availability, is_active: true, updated_at: new Date().toISOString() };
      if (productId) {
        const { data: existing, error: existingError } = await sb.from("partner_brand_products")
          .select("id").eq("id", productId).eq("partner_profile_id", profileId).maybeSingle();
        if (existingError) throw dbError(existingError);
        if (!existing) throw new HttpError(404, "Товар цього бренду не знайдено");
        const { error } = await sb.from("partner_brand_products").update(payload).eq("id", productId).eq("partner_profile_id", profileId);
        if (error) throw dbError(error);
        await audit(user.telegram_id ?? null, "partner_brand_product_updated", productId, { profile_id: profileId, name });
        return { ok: true, product_id: productId };
      }
      const { data, error } = await sb.from("partner_brand_products")
        .insert({ ...payload, partner_profile_id: profileId, created_by_user_id: user.id }).select("id").single();
      if (error) throw dbError(error);
      await audit(user.telegram_id ?? null, "partner_brand_product_created", data.id, { profile_id: profileId, name });
      return { ok: true, product_id: data.id };
    }

    case "POST /partner/brand/product/delete": {
      const profileId = uuid(body.profile_id), productId = uuid(body.product_id);
      await requireBrandManager(user, profileId);
      const { data, error: findError } = await sb.from("partner_brand_products")
        .select("id").eq("id", productId).eq("partner_profile_id", profileId).maybeSingle();
      if (findError) throw dbError(findError);
      if (!data) throw new HttpError(404, "Товар цього бренду не знайдено");
      const { error } = await sb.from("partner_brand_products")
        .update({ is_active: false, updated_at: new Date().toISOString() }).eq("id", productId).eq("partner_profile_id", profileId);
      if (error) throw dbError(error);
      await audit(user.telegram_id ?? null, "partner_brand_product_archived", productId, { profile_id: profileId });
      return { ok: true };
    }

    case "GET /partner/directory": {
      const { data, error } = await sb.from("partner_profiles")
        .select("id,partner_type,display_name,description,phone,email,website,location,location_settings,logo_url,public_slug")
        .eq("status", "approved").eq("is_public", true).order("display_name", { ascending: true }).limit(200);
      if (error) throw dbError(error);
      return { profiles: data ?? [] };
    }

    case "GET /partner/profiles": {
      const { data, error } = await sb.from("partner_members").select("partner_profile_id,member_role,status,partner_profiles(id,partner_type,display_name,description,phone,email,website,location,location_settings,logo_url,status,is_public,public_consent_at,created_at)").eq("user_id", user.id).eq("status", "active");
      if (error) throw dbError(error);
      return { profiles: data ?? [] };
    }


    case "POST /partner/profile/update": {
      const profileId = uuid(body.profile_id);
      const { data: membership, error: membershipError } = await sb.from("partner_members")
        .select("member_role,status,partner_profiles(partner_type)").eq("partner_profile_id", profileId).eq("user_id", user.id).eq("status", "active").maybeSingle();
      if (membershipError) throw dbError(membershipError);
      if (!membership || membership.member_role !== "owner") throw new HttpError(403, "Редагувати партнерський профіль може лише його власник");
      const partnerType = (membership as Any)?.partner_profiles?.partner_type;
      if (body.location_settings !== undefined && !["salon_spa_studio", "training_center"].includes(partnerType)) throw new HttpError(403, "Налаштування місцезнаходження доступні для салонів і навчальних центрів");
      const patch: Any = {};
      if (body.display_name !== undefined) patch.display_name = str(body.display_name, 160, "Назва партнера", true);
      if (body.description !== undefined) patch.description = str(body.description, 3000, "Опис");
      if (body.phone !== undefined) {
        const phone = normalizePhone(str(body.phone, 30, "Телефон", true)!);
        if (!phone) throw bad("Вкажіть коректний телефон");
        patch.phone = str(body.phone, 30, "Телефон", true);
        patch.phone_normalized = phone;
      }
      if (body.email !== undefined) {
        const email = str(body.email, 254, "Email");
        if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw bad("Вкажіть коректний email");
        patch.email = email ? email.toLowerCase() : null;
        patch.email_normalized = email ? email.toLowerCase() : null;
      }
      if (body.website !== undefined) {
        const website = str(body.website, 300, "Сайт");
        if (website && !/^https?:\/\//i.test(website)) throw bad("Адреса сайту має починатися з https:// або http://");
        patch.website = website;
      }
      if (body.location !== undefined) patch.location = str(body.location, 300, "Адреса закладу");
      if (body.location_settings !== undefined) {
        const raw = body.location_settings && typeof body.location_settings === "object" ? body.location_settings : {};
        const base = raw.base && typeof raw.base === "object" ? raw.base : {};
        const region = str(base.region, 100, "Область", true);
        const district = str(base.district, 100, "Район");
        const settlement = str(base.settlement, 120, "Населений пункт", true);
        if (!region || !settlement) throw bad("Вкажіть область і населений пункт закладу");
        patch.location_settings = { base: { region, district: district || "", settlement, studio: true, visit: false }, additional: [] };
      }
      if (body.logo_url !== undefined) {
        const logoUrl = str(body.logo_url, 500, "Логотип");
        if (logoUrl && !/^https?:\/\//i.test(logoUrl)) throw bad("Посилання на логотип має починатися з https:// або http://");
        patch.logo_url = logoUrl;
      }
      if (body.is_public !== undefined) {
        const makePublic = body.is_public === true || body.is_public === "true";
        if (makePublic && body.public_consent !== true && body.public_consent !== "true")
          throw bad("Для публікації потрібно підтвердити згоду на показ даних профілю");
        patch.is_public = makePublic;
        patch.public_consent_at = makePublic ? new Date().toISOString() : null;
      }
      if (!Object.keys(patch).length) throw bad("Немає даних для збереження");
      patch.updated_at = new Date().toISOString();
      const { data, error } = await sb.from("partner_profiles").update(patch).eq("id", profileId)
        .select("id,partner_type,display_name,description,phone,email,website,location,logo_url,status,is_public,public_consent_at,updated_at").maybeSingle();
      if (error) throw dbError(error);
      if (!data) throw new HttpError(404, "Партнерський профіль не знайдено");
      await audit(user.telegram_id ?? null, "partner_profile_updated", profileId, Object.keys(patch));
      return { ok: true, profile: data };
    }

    case "GET /partner/salon/services": {
      const profileId = uuid(q.get("profile_id"));
      await requireSalonManager(user, profileId);
      const [serviceRows, assignmentRows, teamRows] = await Promise.all([
        sb.from("partner_salon_services").select("partner_profile_id,service_id,title,description,duration_minutes,price,is_active")
          .eq("partner_profile_id", profileId).order("created_at", { ascending: false }),
        sb.from("partner_salon_service_specialists").select("service_id,specialist_id,custom_price,custom_duration_minutes,is_active,specialists(id,display_name,photo_url,is_active)")
          .eq("partner_profile_id", profileId).eq("is_active", true),
        sb.from("partner_team_specialists").select("specialist_id,specialists(id,display_name,photo_url,is_active)")
          .eq("partner_profile_id", profileId).eq("status", "active"),
      ]);
      for (const result of [serviceRows, assignmentRows, teamRows]) if (result.error) throw dbError(result.error);
      const assignments = new Map<string, Any[]>();
      for (const row of assignmentRows.data ?? []) {
        if (!row.specialists?.is_active) continue;
        const rows = assignments.get(row.service_id) ?? [];
        rows.push({ id: row.specialist_id, display_name: row.specialists.display_name, photo_url: row.specialists.photo_url,
          price: row.custom_price ?? null, duration_minutes: row.custom_duration_minutes ?? null });
        assignments.set(row.service_id, rows);
      }
      const team = (teamRows.data ?? []).filter((row: Any) => row.specialists?.is_active).map((row: Any) => ({
        id: row.specialist_id, display_name: row.specialists.display_name, photo_url: row.specialists.photo_url,
      }));
      return { profile_id: profileId, team, services: (serviceRows.data ?? []).map((row: Any) => ({
        id: row.service_id, title: row.title, description: row.description,
        duration_minutes: row.duration_minutes, price: row.price,
        is_active: row.is_active, specialists: assignments.get(row.service_id) ?? [],
      })) };
    }

    case "POST /partner/salon/service": {
      const profileId = uuid(body.profile_id);
      await requireSalonManager(user, profileId);
      const title = str(body.title, 120, "Назва послуги", true)!;
      const description = str(body.description, 1000, "Опис");
      const duration = intIn(body.duration_minutes, 5, 480, "Тривалість");
      const price = Number(body.price);
      if (!Number.isFinite(price) || price < 0 || price > 1000000) throw bad("Некоректна ціна послуги");
      const ids = [...new Set((Array.isArray(body.specialist_ids) ? body.specialist_ids : []).map((value: unknown) => uuid(value)))];
      if (ids.length > 50) throw bad("До однієї послуги можна призначити не більше 50 спеціалістів");
      await validateSalonSpecialists(profileId, ids);
      const specialistOverrides = new Map<string, { custom_price: number | null; custom_duration_minutes: number | null }>();
      for (const override of Array.isArray(body.specialist_overrides) ? body.specialist_overrides : []) {
        const specialistId = uuid(override?.specialist_id);
        if (!ids.includes(specialistId)) throw bad("Індивідуальні налаштування можна задати лише призначеним спеціалістам");
        const rawPrice = override?.custom_price;
        const customPrice = rawPrice == null || rawPrice === "" ? null : Number(rawPrice);
        if (customPrice !== null && (!Number.isFinite(customPrice) || customPrice < 0 || customPrice > 1000000)) throw bad("Некоректна індивідуальна ціна");
        const rawDuration = override?.custom_duration_minutes;
        const customDuration = rawDuration == null || rawDuration === "" ? null : intIn(rawDuration, 5, 480, "Індивідуальна тривалість");
        specialistOverrides.set(specialistId, { custom_price: customPrice, custom_duration_minutes: customDuration });
      }
      const serviceId = body.service_id ? uuid(body.service_id) : null;
      if (!serviceId) {
        const { data: service, error: serviceError } = await sb.from("services")
          .insert({ title, description, duration_minutes: duration, price, is_active: true }).select("id").single();
        if (serviceError) throw dbError(serviceError);
        const { error: catalogError } = await sb.from("partner_salon_services")
          .insert({ partner_profile_id: profileId, service_id: service.id, title, description, duration_minutes: duration, price, created_by_user_id: user.id, is_active: true });
        if (catalogError) {
          await sb.from("services").delete().eq("id", service.id);
          throw dbError(catalogError);
        }
        if (ids.length) {
          const { error: assignmentError } = await sb.from("partner_salon_service_specialists").insert(ids.map((specialistId: string) => ({
            partner_profile_id: profileId, service_id: service.id, specialist_id: specialistId, is_active: true,
            custom_price: specialistOverrides.get(specialistId)?.custom_price ?? null,
            custom_duration_minutes: specialistOverrides.get(specialistId)?.custom_duration_minutes ?? null,
          })));
          if (assignmentError) {
            await sb.from("partner_salon_services").delete().eq("partner_profile_id", profileId).eq("service_id", service.id);
            await sb.from("services").delete().eq("id", service.id);
            throw dbError(assignmentError);
          }
        }
        await audit(user.telegram_id ?? null, "partner_salon_service_created", service.id, { profile_id: profileId, title, assigned_specialists: ids.length });
        return { ok: true, service_id: service.id };
      }
      const { data: catalogRow, error: catalogCheckError } = await sb.from("partner_salon_services")
        .select("service_id").eq("partner_profile_id", profileId).eq("service_id", serviceId).maybeSingle();
      if (catalogCheckError) throw dbError(catalogCheckError);
      if (!catalogRow) throw new HttpError(404, "Послугу цього салону не знайдено");
      const { error: catalogUpdateError } = await sb.from("partner_salon_services")
        .update({ title, description, duration_minutes: duration, price, is_active: true, updated_at: new Date().toISOString() })
        .eq("partner_profile_id", profileId).eq("service_id", serviceId);
      if (catalogUpdateError) throw dbError(catalogUpdateError);
      if (Array.isArray(body.specialist_ids)) {
        const { data: existing, error: existingError } = await sb.from("partner_salon_service_specialists")
          .select("specialist_id").eq("partner_profile_id", profileId).eq("service_id", serviceId);
        if (existingError) throw dbError(existingError);
        if (ids.length) {
          const { error: upsertError } = await sb.from("partner_salon_service_specialists").upsert(ids.map((specialistId: string) => ({
            partner_profile_id: profileId, service_id: serviceId, specialist_id: specialistId, is_active: true,
            custom_price: specialistOverrides.get(specialistId)?.custom_price ?? null,
            custom_duration_minutes: specialistOverrides.get(specialistId)?.custom_duration_minutes ?? null,
          })), { onConflict: "partner_profile_id,service_id,specialist_id" });
          if (upsertError) throw dbError(upsertError);
        }
        const removeIds = (existing ?? []).map((row: Any) => row.specialist_id).filter((id: string) => !ids.includes(id));
        if (removeIds.length) {
          const { error: removeError } = await sb.from("partner_salon_service_specialists").delete()
            .eq("partner_profile_id", profileId).eq("service_id", serviceId).in("specialist_id", removeIds);
          if (removeError) throw dbError(removeError);
        }
      }
      await audit(user.telegram_id ?? null, "partner_salon_service_updated", serviceId, { profile_id: profileId, title, assigned_specialists: ids.length });
      return { ok: true, service_id: serviceId };
    }

    case "POST /partner/salon/service/delete": {
      const profileId = uuid(body.profile_id), serviceId = uuid(body.service_id);
      await requireSalonManager(user, profileId);
      const { data: row, error: rowError } = await sb.from("partner_salon_services")
        .select("service_id").eq("partner_profile_id", profileId).eq("service_id", serviceId).maybeSingle();
      if (rowError) throw dbError(rowError);
      if (!row) throw new HttpError(404, "Послугу цього салону не знайдено");
      const { error: catalogError } = await sb.from("partner_salon_services")
        .update({ is_active: false, updated_at: new Date().toISOString() }).eq("partner_profile_id", profileId).eq("service_id", serviceId);
      if (catalogError) throw dbError(catalogError);
      const { error: assignmentError } = await sb.from("partner_salon_service_specialists")
        .update({ is_active: false }).eq("partner_profile_id", profileId).eq("service_id", serviceId);
      if (assignmentError) throw dbError(assignmentError);
      await audit(user.telegram_id ?? null, "partner_salon_service_archived", serviceId, { profile_id: profileId });
      return { ok: true };
    }

    case "GET /partner/invitations": {
      const now = new Date().toISOString();
      const sentResult = await sb.from("partner_invitations")
        .select("id,partner_profile_id,invited_by_user_id,invite_method,target_telegram_id,target_email_normalized,target_phone_normalized,status,expires_at,created_at,partner_profiles(display_name,partner_type)")
        .eq("invited_by_user_id", user.id).eq("status", "pending").gt("expires_at", now)
        .order("created_at", { ascending: false }).limit(100);
      if (sentResult.error) throw dbError(sentResult.error);
      const receivedQueries: Any[] = [];
      if (user.telegram_id) receivedQueries.push(sb.from("partner_invitations")
        .select("id,partner_profile_id,invited_by_user_id,invite_method,status,expires_at,created_at,partner_profiles(display_name,partner_type)")
        .eq("invite_method", "telegram").eq("target_telegram_id", String(user.telegram_id)).eq("status", "pending").gt("expires_at", now));
      const email = String(user.email ?? "").trim().toLowerCase();
      if (email && user.email_verified_at) receivedQueries.push(sb.from("partner_invitations")
        .select("id,partner_profile_id,invited_by_user_id,invite_method,status,expires_at,created_at,partner_profiles(display_name,partner_type)")
        .eq("invite_method", "email").eq("target_email_normalized", email).eq("status", "pending").gt("expires_at", now));
      const phone = user.phone ? normalizePhone(String(user.phone)) : null;
      if (user.phone_verified_at && phone) receivedQueries.push(sb.from("partner_invitations")
        .select("id,partner_profile_id,invited_by_user_id,invite_method,status,expires_at,created_at,partner_profiles(display_name,partner_type)")
        .eq("invite_method", "phone").eq("target_phone_normalized", phone).eq("status", "pending").gt("expires_at", now));
      const receivedResults = await Promise.all(receivedQueries);
      for (const result of receivedResults) if (result.error) throw dbError(result.error);
      const received = receivedResults.flatMap((result: Any) => result.data ?? []);
      const sentIds = new Set((sentResult.data ?? []).map((x: Any) => x.id));
      return { sent: sentResult.data ?? [], received: received.filter((x: Any) => !sentIds.has(x.id)) };
    }

    case "GET /partner/team/specialist-invitations": {
      if (!["specialist", "partner"].includes(user.role)) return { invitations: [] };
      const specialist = await mySpecialist(user);
      if (!specialist) return { invitations: [] };
      const { data, error } = await sb.from("partner_team_specialists")
        .select("id,partner_profile_id,created_at,partner_profiles(display_name,location,phone,email)")
        .eq("specialist_id", specialist.id).eq("status", "pending").order("created_at", { ascending: false });
      if (error) throw dbError(error);
      return { invitations: data ?? [] };
    }

    case "GET /partner/team": {
      const profileId = uuid(q.get("profile_id"));
      const partnerProfile = await requireApprovedPartnerProfile(profileId);
      const { data: access, error: accessError } = await sb.from("partner_members")
        .select("member_role,status").eq("partner_profile_id", profileId).eq("user_id", user.id).eq("status", "active").maybeSingle();
      if (accessError) throw dbError(accessError);
      if (!access) throw new HttpError(403, "Немає доступу до цієї партнерської команди");
      const teamEnabled = partnerProfile.partner_type === "salon_spa_studio";
      const { data: members, error: membersError } = teamEnabled ? await sb.from("partner_members")
        .select("user_id,member_role,status,accepted_at,created_at,users!partner_members_user_id_fkey(full_name,username)")
        .eq("partner_profile_id", profileId).eq("status", "active").order("created_at", { ascending: true }) : { data: [], error: null };
      if (membersError) throw dbError(membersError);
      let invitations: Any[] = [];
      if (teamEnabled && ["owner", "manager"].includes(access.member_role)) {
        const result = await sb.from("partner_invitations")
          .select("id,invite_method,target_telegram_id,target_email_normalized,target_phone_normalized,admin_target_email,status,expires_at,created_at")
          .eq("partner_profile_id", profileId).eq("status", "pending").gt("expires_at", new Date().toISOString())
          .order("created_at", { ascending: false }).limit(100);
        if (result.error) throw dbError(result.error);
        invitations = result.data ?? [];
      }
      let referral: Any = null;
      if (["owner", "manager"].includes(access.member_role)) {
        const { data: codeRow, error: codeError } = await sb.from("partner_referral_codes").select("id,code,is_active").eq("partner_profile_id", profileId).eq("is_active", true).maybeSingle();
        if (codeError) throw dbError(codeError);
        if (codeRow) {
          const [{ count: clicks, error: clickError }, { count: registrations, error: conversionError }] = await Promise.all([
            sb.from("partner_referral_clicks").select("id", { count: "exact", head: true }).eq("referral_code_id", codeRow.id),
            sb.from("partner_referral_clicks").select("id", { count: "exact", head: true }).eq("referral_code_id", codeRow.id).not("converted_user_id", "is", null),
          ]);
          if (clickError) throw dbError(clickError);
          if (conversionError) throw dbError(conversionError);
          referral = { code: codeRow.code, url: "https://masaj-pt.pages.dev/?ref=" + codeRow.code, clicks: clicks ?? 0, registrations: registrations ?? 0 };
        }
      }
      let specialists: Any[] = [];
      if (teamEnabled) {
        const canManageTeam = ["owner", "manager"].includes(access.member_role);
        const visibleStatuses = canManageTeam ? ["pending", "active", "declined"] : ["active"];
        const { data: links, error: linksError } = await sb.from("partner_team_specialists")
          .select("id,specialist_id,status,created_at,responded_at")
          .eq("partner_profile_id", profileId).in("status", visibleStatuses).order("created_at", { ascending: true });
        if (linksError) throw dbError(linksError);
        const specialistIds = (links ?? []).map((x: Any) => x.specialist_id);
        const { data: specialistRows, error: specialistError } = specialistIds.length
          ? await sb.from("specialists").select("id,user_id,display_name,bio,experience_years,photo_url,is_active,is_archived").in("id", specialistIds)
          : { data: [], error: null };
        if (specialistError) throw dbError(specialistError);
        const userIds = [...new Set((specialistRows ?? []).map((x: Any) => x.user_id))];
        const userFields = canManageTeam ? "id,full_name,username,phone,email" : "id,full_name,username";
        const { data: userRows, error: usersError } = userIds.length
          ? await sb.from("users").select(userFields).in("id", userIds)
          : { data: [], error: null };
        if (usersError) throw dbError(usersError);
        const usersById = new Map((userRows ?? []).map((x: Any) => [x.id, x]));
        const specialistsById = new Map((specialistRows ?? []).map((x: Any) => [x.id, x]));
        specialists = (links ?? []).map((link: Any) => {
          const specialist = specialistsById.get(link.specialist_id) as Any;
          return { ...link, specialist: specialist ? { ...specialist, user: usersById.get(specialist.user_id) ?? null } : null };
        });
      }
      return { members: members ?? [], invitations, my_role: access.member_role, referral, specialists };
    }

    case "POST /partner/invitations": {
      const profileId = uuid(body.profile_id);
      await requireApprovedPartnerProfile(profileId, "salon_spa_studio");
      const { data: access, error: accessError } = await sb.from("partner_members")
        .select("member_role,status").eq("partner_profile_id", profileId).eq("user_id", user.id).eq("status", "active").maybeSingle();
      if (accessError) throw dbError(accessError);
      if (!access || !["owner", "manager"].includes(access.member_role)) throw new HttpError(403, "Запрошувати учасників можуть лише власник або менеджер");
      const method = str(body.method, 20, "Спосіб запрошення", true)!;
      if (!["telegram", "email", "phone", "link"].includes(method)) throw bad("Оберіть коректний спосіб запрошення");
      const values: Any = { target_telegram_id: null, target_email_normalized: null, target_phone_normalized: null, token_hash: null };
      let targetUser: Any = null;
      let inviteUrl: string | null = null;
      if (method === "telegram") {
        const target = str(body.target, 20, "Telegram ID", true)!;
        if (!/^\d{1,20}$/.test(target) || /^0+$/.test(target) || BigInt(target) > 9223372036854775807n) throw bad("Вкажіть коректний Telegram ID користувача");
        values.target_telegram_id = target;
        if (String(user.telegram_id ?? "") === target) throw bad("Не можна запросити самого себе");
        const found = await sb.from("users").select("id,telegram_id").eq("telegram_id", target).maybeSingle();
        if (found.error) throw dbError(found.error);
        targetUser = found.data;
      } else if (method === "email") {
        const target = str(body.target, 254, "Email", true)!.toLowerCase();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(target)) throw bad("Вкажіть коректний email");
        if (String(user.email ?? "").toLowerCase() === target) throw bad("Не можна запросити самого себе");
        values.target_email_normalized = target;
        const found = await sb.from("users").select("id,telegram_id").eq("email", target).not("email_verified_at", "is", null).maybeSingle();
        if (found.error) throw dbError(found.error);
        targetUser = found.data;
      } else if (method === "phone") {
        const targetRaw = str(body.target, 30, "Телефон", true)!;
        const target = normalizePhone(targetRaw);
        if (!target) throw bad("Вкажіть коректний номер телефону");
        if (user.phone && normalizePhone(String(user.phone)) === target) throw bad("Не можна запросити самого себе");
        values.target_phone_normalized = target;
        const found = await sb.from("users").select("id,phone,telegram_id").not("phone", "is", null).not("phone_verified_at", "is", null).limit(1000);
        if (found.error) throw dbError(found.error);
        targetUser = (found.data ?? []).find((row: Any) => normalizePhone(String(row.phone)) === target) ?? null;
      } else {
        const bytes = crypto.getRandomValues(new Uint8Array(32));
        const token = [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
        const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
        values.token_hash = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
        inviteUrl = "https://masaj-pt.pages.dev/#partner_invite=" + token;
      }
      const { data: profile, error: profileError } = await sb.from("partner_profiles")
        .select("display_name,owner_user_id").eq("id", profileId).maybeSingle();
      if (profileError) throw dbError(profileError);
      if (!profile) throw new HttpError(404, "Партнерський профіль не знайдено");
      if (targetUser?.id === profile.owner_user_id) throw bad("Ця людина вже є власником профілю");
      if (targetUser?.id) {
        const { data: existingMember, error: memberLookupError } = await sb.from("partner_members")
          .select("status").eq("partner_profile_id", profileId).eq("user_id", targetUser.id).maybeSingle();
        if (memberLookupError) throw dbError(memberLookupError);
        if (existingMember?.status === "active") throw new HttpError(409, "Ця людина вже є учасником команди");
      }
      const { data: invitation, error } = await sb.from("partner_invitations").insert({
        partner_profile_id: profileId, invited_by_user_id: user.id, invite_method: method,
        ...values, expires_at: new Date(Date.now() + 7 * 86400000).toISOString(),
      }).select("id,partner_profile_id,invite_method,status,expires_at,created_at").single();
      if (error) throw dbError(error);
      if (!inviteUrl) inviteUrl = "https://masaj-pt.pages.dev/?open=partners&invitation=" + encodeURIComponent(invitation.id);
      let notificationCreated = false, notificationId: string | null = null;
      if (targetUser?.id) {
        notificationId = await createInAppNotification({
          recipient_user_id: targetUser.id, notification_type: "partner_invitation",
          title: "Запрошення до партнерської команди",
          body: "Вас запросили приєднатися до команди «" + profile.display_name + "». Відкрийте розділ «Партнерам», щоб прийняти запрошення.",
          data: { invitation_id: invitation.id, partner_profile_id: profileId },
          dedupe_key: "partner-invitation:" + invitation.id,
        });
        notificationCreated = !!notificationId;
      }
      const telegramTarget = method === "telegram" ? values.target_telegram_id : targetUser?.telegram_id;
      let telegramSent = false;
      if (targetUser?.id && notificationId) {
        telegramSent = await sendTrackedTelegramNotification(notificationId, targetUser.id,
          "Вас запросили до партнерської команди «" + profile.display_name + "». Відкрийте партнерський кабінет, щоб переглянути та прийняти запрошення.",
          { inline_keyboard: [[{ text: "Відкрити партнерський кабінет", web_app: { url: "https://masaj-pt.pages.dev/?open=partners" } }]] },
          method === "telegram" ? values.target_telegram_id : null);
      } else if (telegramTarget) {
        const sent = await tg("sendMessage", {
          chat_id: String(telegramTarget),
          text: "Вас запросили до партнерської команди «" + profile.display_name + "». Відкрийте партнерський кабінет, щоб переглянути та прийняти запрошення.",
          reply_markup: { inline_keyboard: [[{ text: "Відкрити партнерський кабінет", web_app: { url: "https://masaj-pt.pages.dev/?open=partners" } }]] },
        });
        telegramSent = sent?.ok === true;
      }
      await audit(user.telegram_id ?? null, "partner_invitation_created", invitation.id, { partner_profile_id: profileId, invite_method: method, telegram_sent: telegramSent });
      return { invitation, invite_url: inviteUrl, notification_created: notificationCreated, telegram_sent: telegramSent };
    }

    case "POST /partner/invitations/accept": {
      const token = body.token == null ? null : str(body.token, 128, "Токен", true);
      const invitationId = body.id == null ? null : uuid(body.id);
      if (!token && !invitationId) throw bad("Не вказано запрошення");
      let query = sb.from("partner_invitations").select("*,partner_profiles(id,display_name,partner_type,owner_user_id)");
      if (token) {
        if (!/^[a-f0-9]{64}$/i.test(token)) throw bad("Посилання запрошення некоректне");
        const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
        const hash = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
        query = query.in("invite_method", ["link", "phone"]).eq("token_hash", hash);
      } else query = query.eq("id", invitationId);
      const { data: invitation, error } = await query.maybeSingle();
      if (error) throw dbError(error);
      if (!invitation) throw new HttpError(404, "Запрошення не знайдено або посилання недійсне");
      if (invitation.status !== "pending") throw new HttpError(409, "Це запрошення вже використано або відкликано");
      if (!invitation.admin_target_email && invitation.partner_profiles?.partner_type !== "salon_spa_studio") throw new HttpError(403, "Запрошення до команди доступне лише для салонів, SPA та студій");
      if (new Date(invitation.expires_at).getTime() <= Date.now()) {
        await sb.from("partner_invitations").update({ status: "expired" }).eq("id", invitation.id).eq("status", "pending");
        throw new HttpError(410, "Термін дії запрошення минув");
      }
      if (invitation.invited_by_user_id === user.id || invitation.partner_profiles?.owner_user_id === user.id) throw bad("Не можна прийняти власне запрошення");
      if (invitation.invite_method === "telegram" && String(user.telegram_id ?? "") !== String(invitation.target_telegram_id)) throw new HttpError(403, "Це запрошення адресоване іншому Telegram-акаунту");
      const invitationEmail = invitation.admin_target_email || invitation.target_email_normalized;
      if (invitationEmail && user.email && String(user.email).trim().toLowerCase() !== String(invitationEmail).trim().toLowerCase()) throw new HttpError(403, "Email вашого профілю не збігається з адресою запрошення. Відкрийте запрошення у правильному акаунті або зверніться до адміністратора.");
      if (invitation.invite_method === "email" && (!user.email_verified_at || String(user.email ?? "").trim().toLowerCase() !== invitation.target_email_normalized)) throw new HttpError(403, "Увійдіть в акаунт із підтвердженою поштою, на яку надіслано запрошення");
      if (invitation.invite_method === "phone" && (!user.phone_verified_at || !user.phone || normalizePhone(String(user.phone)) !== invitation.target_phone_normalized)) throw new HttpError(403, "Номер телефону профілю не збігається із запрошенням");
      const { data: existing, error: existingError } = await sb.from("partner_members")
        .select("id,status").eq("partner_profile_id", invitation.partner_profile_id).eq("user_id", user.id).maybeSingle();
      if (existingError) throw dbError(existingError);
      if (existing?.status === "active") throw new HttpError(409, "Ви вже є учасником цієї команди");
      const acceptedAt = new Date().toISOString();
      const { data: accepted, error: acceptError } = await sb.from("partner_invitations").update({
        status: "accepted", accepted_by_user_id: user.id, accepted_at: acceptedAt,
      }).eq("id", invitation.id).eq("status", "pending").select("id").maybeSingle();
      if (acceptError) throw dbError(acceptError);
      if (!accepted) throw new HttpError(409, "Запрошення вже прийнято або відкликано");
      const { error: memberError } = await sb.from("partner_members").upsert({
        partner_profile_id: invitation.partner_profile_id, user_id: user.id, member_role: invitation.admin_target_email ? "owner" : "member",
        status: "active", invited_by_user_id: invitation.invited_by_user_id, accepted_at: acceptedAt,
      }, { onConflict: "partner_profile_id,user_id" });
      if (memberError) {
        const { error: rollbackError } = await sb.from("partner_invitations").update({
          status: "pending", accepted_by_user_id: null, accepted_at: null,
        }).eq("id", invitation.id).eq("status", "accepted").eq("accepted_by_user_id", user.id);
        if (rollbackError) console.error("partner invitation rollback failed", rollbackError);
        throw dbError(memberError);
      }
      if (invitation.admin_target_email) {
        const { error: transferError } = await sb.from("partner_profiles").update({ owner_user_id: user.id }).eq("id", invitation.partner_profile_id).eq("owner_user_id", invitation.partner_profiles?.owner_user_id);
        if (transferError) {
          await sb.from("partner_members").update({ status: "removed" }).eq("partner_profile_id", invitation.partner_profile_id).eq("user_id", user.id);
          await sb.from("partner_invitations").update({ status: "pending", accepted_by_user_id: null, accepted_at: null }).eq("id", invitation.id).eq("status", "accepted");
          throw dbError(transferError);
        }
        const { error: oldOwnerError } = await sb.from("partner_members").update({ status: "removed" }).eq("partner_profile_id", invitation.partner_profile_id).eq("user_id", invitation.partner_profiles?.owner_user_id).eq("member_role", "owner");
        if (oldOwnerError) console.error("provisional admin owner membership cleanup failed", oldOwnerError);
      }
      const { error: partnerRoleError } = await sb.from("users").update({ role: "partner" }).eq("id", user.id).eq("role", "patient");
      if (partnerRoleError) throw dbError(partnerRoleError);
      await audit(user.telegram_id ?? null, "partner_invitation_accepted", invitation.id, { partner_profile_id: invitation.partner_profile_id });
      return { ok: true, profile: { ...invitation.partner_profiles, owner_user_id: invitation.admin_target_email ? user.id : invitation.partner_profiles?.owner_user_id }, became_owner: !!invitation.admin_target_email };
    }

    case "POST /partner/invitations/revoke": {
      const invitationId = uuid(body.id);
      const { data: invitation, error: loadError } = await sb.from("partner_invitations")
        .select("id,partner_profile_id,status").eq("id", invitationId).maybeSingle();
      if (loadError) throw dbError(loadError);
      if (!invitation) throw new HttpError(404, "Запрошення не знайдено");
      await requireApprovedPartnerProfile(invitation.partner_profile_id, "salon_spa_studio");
      const { data: access, error: accessError } = await sb.from("partner_members")
        .select("member_role,status").eq("partner_profile_id", invitation.partner_profile_id).eq("user_id", user.id).eq("status", "active").maybeSingle();
      if (accessError) throw dbError(accessError);
      if (!access || !["owner", "manager"].includes(access.member_role)) throw new HttpError(403, "Відкликати запрошення може лише власник або менеджер");
      if (invitation.status !== "pending") throw new HttpError(409, "Це запрошення вже не активне");
      const { data: revoked, error } = await sb.from("partner_invitations").update({ status: "revoked", revoked_at: new Date().toISOString() })
        .eq("id", invitationId).eq("status", "pending").select("id").maybeSingle();
      if (error) throw dbError(error);
      if (!revoked) throw new HttpError(409, "Запрошення вже використано або відкликано");
      await audit(user.telegram_id ?? null, "partner_invitation_revoked", invitationId, { partner_profile_id: invitation.partner_profile_id });
      return { ok: true };
    }

    case "POST /partner/team/specialists/invite": {
      const profileId = uuid(body.profile_id);
      const { data: profile, error: profileError } = await sb.from("partner_profiles")
        .select("id,display_name,partner_type,status").eq("id", profileId).maybeSingle();
      if (profileError) throw dbError(profileError);
      if (!profile || profile.partner_type !== "salon_spa_studio" || profile.status !== "approved")
        throw new HttpError(403, "Запрошувати спеціалістів можуть лише схвалені салони, SPA та студії");
      const { data: access, error: accessError } = await sb.from("partner_members")
        .select("member_role,status").eq("partner_profile_id", profileId).eq("user_id", user.id).eq("status", "active").maybeSingle();
      if (accessError) throw dbError(accessError);
      if (!access || !["owner", "manager"].includes(access.member_role))
        throw new HttpError(403, "Запрошувати спеціалістів може лише власник або менеджер");
      const method = str(body.method, 20, "Спосіб пошуку", true)!;
      if (!["telegram", "email", "phone"].includes(method)) throw bad("Оберіть Telegram ID, email або телефон");
      const target = str(body.target, 254, "Контакт спеціаліста", true)!;
      let userQuery: Any;
      if (method === "telegram") {
        if (!/^\d{1,20}$/.test(target) || /^0+$/.test(target)) throw bad("Вкажіть коректний Telegram ID");
        userQuery = sb.from("users").select("id,telegram_id,full_name,email,phone").eq("telegram_id", target).maybeSingle();
      } else if (method === "email") {
        const email = target.toLowerCase();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw bad("Вкажіть коректний email");
        userQuery = sb.from("users").select("id,telegram_id,full_name,email,phone").eq("email", email).not("email_verified_at", "is", null).maybeSingle();
      } else {
        const phone = normalizePhone(target);
        if (!phone) throw bad("Вкажіть коректний номер телефону");
        const { data: rows, error } = await sb.from("users").select("id,telegram_id,full_name,email,phone").not("phone", "is", null).not("phone_verified_at", "is", null).limit(2000);
        if (error) throw dbError(error);
        const found = (rows ?? []).find((x: Any) => normalizePhone(String(x.phone)) === phone);
        userQuery = Promise.resolve({ data: found ?? null, error: null });
      }
      const found = await userQuery;
      if (found.error) throw dbError(found.error);
      if (!found.data) throw new HttpError(404, "Акаунт не знайдено. Спеціаліст має спочатку зареєструватися на Masaj.pt");
      if (found.data.id === user.id) throw bad("Не можна запросити себе");
      const { data: specialist, error: specialistError } = await sb.from("specialists")
        .select("id,user_id,display_name,is_archived").eq("user_id", found.data.id).eq("is_archived", false).maybeSingle();
      if (specialistError) throw dbError(specialistError);
      if (!specialist) throw new HttpError(409, "Для цього акаунта ще немає профілю спеціаліста. Запросіть людину спочатку завершити реєстрацію спеціаліста — новий дубль профілю не створюється.");
      const { data: activeElsewhere, error: activeError } = await sb.from("partner_team_specialists")
        .select("partner_profile_id").eq("specialist_id", specialist.id).eq("status", "active").maybeSingle();
      if (activeError) throw dbError(activeError);
      if (activeElsewhere && activeElsewhere.partner_profile_id !== profileId)
        throw new HttpError(409, "Цей спеціаліст уже приєднаний до іншої команди");
      const { data: existing, error: existingError } = await sb.from("partner_team_specialists")
        .select("id,status").eq("partner_profile_id", profileId).eq("specialist_id", specialist.id).maybeSingle();
      if (existingError) throw dbError(existingError);
      if (existing?.status === "active") throw new HttpError(409, "Цей спеціаліст уже у вашій команді");
      if (existing?.status === "pending") throw new HttpError(409, "Запрошення цьому спеціалісту вже очікує відповіді. Скасуйте його перед повторним надсиланням.");
      const { data: link, error: linkError } = await sb.from("partner_team_specialists").upsert({
        partner_profile_id: profileId, specialist_id: specialist.id, invited_by_user_id: user.id,
        status: "pending", responded_at: null,
      }, { onConflict: "partner_profile_id,specialist_id" }).select("id,status").single();
      if (linkError) throw dbError(linkError);
      const teamInviteNoticeId = await createInAppNotification({
        recipient_user_id: found.data.id, notification_type: "partner_team_specialist_invite",
        title: "Запрошення до команди салону",
        body: "«" + profile.display_name + "» запрошує вас приєднатися як спеціаліста. Профіль буде прив’язаний лише після вашої згоди.",
        data: { team_link_id: link.id, partner_profile_id: profileId },
        dedupe_key: "partner-team-specialist:" + link.id + ":" + crypto.randomUUID(),
      });
      const telegramSent = await sendTrackedTelegramNotification(teamInviteNoticeId, found.data.id,
        "Вас запросили до команди «" + profile.display_name + "» на Masaj.pt. Відкрийте партнерський кабінет, щоб підтвердити або відхилити приєднання. Профіль не буде прив’язано без вашої згоди.",
        { inline_keyboard: [[{ text: "Переглянути запрошення", web_app: { url: "https://masaj-pt.pages.dev/?open=partners" } }]] });
      await audit(user.telegram_id ?? null, "partner_team_specialist_invited", link.id, { partner_profile_id: profileId, specialist_id: specialist.id });
      return { ok: true, invitation: link, specialist_name: specialist.display_name, telegram_sent: telegramSent };
    }

    case "POST /partner/team/specialists/cancel-invite": {
      const profileId = uuid(body.profile_id), linkId = uuid(body.id);
      await requireApprovedPartnerProfile(profileId, "salon_spa_studio");
      const { data: access, error: accessError } = await sb.from("partner_members")
        .select("member_role,status").eq("partner_profile_id", profileId).eq("user_id", user.id).eq("status", "active").maybeSingle();
      if (accessError) throw dbError(accessError);
      if (!access || !["owner", "manager"].includes(access.member_role))
        throw new HttpError(403, "Скасувати запрошення може лише власник або менеджер");
      const { data: link, error: linkError } = await sb.from("partner_team_specialists")
        .select("id,status").eq("id", linkId).eq("partner_profile_id", profileId).maybeSingle();
      if (linkError) throw dbError(linkError);
      if (!link || link.status !== "pending") throw new HttpError(409, "Запрошення вже не очікує відповіді");
      const { data: cancelled, error: cancelError } = await sb.from("partner_team_specialists")
        .update({ status: "removed", responded_at: new Date().toISOString() })
        .eq("id", linkId).eq("partner_profile_id", profileId).eq("status", "pending")
        .select("id").maybeSingle();
      if (cancelError) throw dbError(cancelError);
      if (!cancelled) throw new HttpError(409, "Запрошення вже прийнято, відхилено або скасовано");
      await audit(user.telegram_id ?? null, "partner_team_specialist_invite_cancelled", linkId, { partner_profile_id: profileId });
      return { ok: true };
    }

    case "POST /partner/team/specialists/respond": {
      need(user, ["specialist", "partner"]);
      const linkId = uuid(body.id);
      const decision = body.decision === "accept" ? "active" : body.decision === "decline" ? "declined" : null;
      if (!decision) throw bad("Оберіть прийняти або відхилити запрошення");
      const specialist = await mySpecialist(user);
      if (!specialist) throw new HttpError(404, "Профіль спеціаліста не знайдено");
      const { data: link, error: linkError } = await sb.from("partner_team_specialists")
        .select("id,partner_profile_id,status,partner_profiles(display_name,partner_type,status)")
        .eq("id", linkId).eq("specialist_id", specialist.id).maybeSingle();
      if (linkError) throw dbError(linkError);
      if (!link || link.status !== "pending") throw new HttpError(404, "Запрошення вже неактивне");
      if (link.partner_profiles?.partner_type !== "salon_spa_studio" || link.partner_profiles?.status !== "approved")
        throw new HttpError(409, "Партнерський профіль більше не може приймати спеціалістів");
      if (decision === "active") {
        const { data: existingActive, error: activeError } = await sb.from("partner_team_specialists")
          .select("id,partner_profile_id").eq("specialist_id", specialist.id).eq("status", "active").maybeSingle();
        if (activeError) throw dbError(activeError);
        if (existingActive) throw new HttpError(409, "Ви вже приєднані до іншої команди. Спочатку попросіть її власника від’єднати ваш профіль.");
      }
      const { data: updated, error: updateError } = await sb.from("partner_team_specialists")
        .update({ status: decision, responded_at: new Date().toISOString() }).eq("id", linkId).eq("status", "pending")
        .select("id,status,partner_profile_id").maybeSingle();
      if (updateError) throw dbError(updateError);
      if (!updated) throw new HttpError(409, "Запрошення вже оброблено");
      if (decision === "active") {
        const { data: membership, error: membershipError } = await sb.from("partner_members")
          .select("id,member_role,status,membership_source").eq("partner_profile_id", link.partner_profile_id).eq("user_id", user.id).maybeSingle();
        if (membershipError) throw dbError(membershipError);
        if (!membership) {
          const { error } = await sb.from("partner_members").insert({
            partner_profile_id: link.partner_profile_id, user_id: user.id, member_role: "member",
            status: "active", invited_by_user_id: null, accepted_at: new Date().toISOString(), membership_source: "specialist_team",
          });
          if (error) {
            await sb.from("partner_team_specialists").update({ status: "pending", responded_at: null }).eq("id", linkId).eq("status", "active");
            throw dbError(error);
          }
        } else {
          const { error } = await sb.from("partner_members").update({
            status: "active", accepted_at: new Date().toISOString(),
            membership_source: membership.membership_source || "invitation",
          }).eq("id", membership.id);
          if (error) throw dbError(error);
        }
      }
      const { data: teamManagers, error: managersError } = await sb.from("partner_members")
        .select("user_id").eq("partner_profile_id", link.partner_profile_id).eq("status", "active").in("member_role", ["owner", "manager"]);
      if (managersError) throw dbError(managersError);
      const responseTitle = decision === "active" ? "Спеціаліст приєднався до команди" : "Спеціаліст відхилив запрошення";
      const responseBody = decision === "active"
        ? "«" + (specialist.display_name || "Спеціаліст") + "» підтвердив приєднання до команди «" + link.partner_profiles.display_name + "»."
        : "«" + (specialist.display_name || "Спеціаліст") + "» відхилив запрошення до команди «" + link.partner_profiles.display_name + "».";
      for (const manager of teamManagers ?? []) {
        if (!manager.user_id) continue;
        const noticeId = await createInAppNotification({
          recipient_user_id: manager.user_id, notification_type: decision === "active" ? "partner_team_specialist_joined" : "partner_team_specialist_declined",
          title: responseTitle, body: responseBody,
          data: { team_link_id: linkId, partner_profile_id: link.partner_profile_id, specialist_id: specialist.id },
          dedupe_key: "partner-team-specialist-response:" + linkId + ":" + decision + ":" + crypto.randomUUID(),
        });
        await sendTrackedTelegramNotification(noticeId, manager.user_id, responseBody,
          { inline_keyboard: [[{ text: "Відкрити партнерський кабінет", web_app: { url: "https://masaj-pt.pages.dev/?open=partners" } }]] });
      }
      await audit(user.telegram_id ?? null, decision === "active" ? "partner_team_specialist_joined" : "partner_team_specialist_declined", linkId, { partner_profile_id: link.partner_profile_id, specialist_id: specialist.id });
      return { ok: true, status: decision };
    }

    case "POST /partner/team/specialists/remove": {
      const profileId = uuid(body.profile_id), specialistId = uuid(body.specialist_id);
      await requireApprovedPartnerProfile(profileId, "salon_spa_studio");
      const { data: access, error: accessError } = await sb.from("partner_members")
        .select("member_role,status").eq("partner_profile_id", profileId).eq("user_id", user.id).eq("status", "active").maybeSingle();
      if (accessError) throw dbError(accessError);
      if (!access || !["owner", "manager"].includes(access.member_role)) throw new HttpError(403, "Від’єднати спеціаліста може лише власник або менеджер");
      const { data: specialistOwner, error: specialistOwnerError } = await sb.from("specialists")
        .select("user_id").eq("id", specialistId).maybeSingle();
      if (specialistOwnerError) throw dbError(specialistOwnerError);
      let member: Any = null;
      if (specialistOwner?.user_id) {
        const { data, error: memberError } = await sb.from("partner_members").select("id,membership_source,member_role")
          .eq("partner_profile_id", profileId).eq("user_id", specialistOwner.user_id).maybeSingle();
        if (memberError) throw dbError(memberError);
        member = data;
      }
      if (access.member_role === "manager" && (!member || member.member_role !== "member"))
        throw new HttpError(403, "Менеджер може від’єднувати лише спеціалістів зі звичайною роллю учасника");
      const { data: link, error: linkError } = await sb.from("partner_team_specialists")
        .select("id").eq("partner_profile_id", profileId).eq("specialist_id", specialistId).eq("status", "active").maybeSingle();
      if (linkError) throw dbError(linkError);
      if (!link) throw new HttpError(404, "Спеціаліста не знайдено у цій команді");
      const { error } = await sb.from("partner_team_specialists").update({ status: "removed", responded_at: new Date().toISOString() }).eq("id", link.id);
      if (error) throw dbError(error);
      // Removing a specialist also revokes the membership originally granted by the team invitation.
      // The manager guard above prevents removing another manager's membership.
      if (member?.membership_source === "specialist_team") {
        const { error: removeMembershipError } = await sb.from("partner_members").update({ status: "removed" }).eq("id", member.id);
        if (removeMembershipError) throw dbError(removeMembershipError);
      }
      await audit(user.telegram_id ?? null, "partner_team_specialist_removed", link.id, { partner_profile_id: profileId, specialist_id: specialistId });
      return { ok: true };
    }

    case "POST /partner/team/role": {
      const profileId = uuid(body.profile_id), memberId = uuid(body.user_id);
      await requireApprovedPartnerProfile(profileId, "salon_spa_studio");
      const role = str(body.member_role, 20, "Роль", true)!;
      if (!["manager", "member"].includes(role)) throw bad("Некоректна роль учасника");
      const { data: owner, error: ownerError } = await sb.from("partner_members")
        .select("member_role,status").eq("partner_profile_id", profileId).eq("user_id", user.id).eq("status", "active").maybeSingle();
      if (ownerError) throw dbError(ownerError);
      if (!owner || owner.member_role !== "owner") throw new HttpError(403, "Змінювати ролі може лише власник партнерського профілю");
      const { data: target, error: targetError } = await sb.from("partner_members")
        .select("id,member_role").eq("partner_profile_id", profileId).eq("user_id", memberId).eq("status", "active").maybeSingle();
      if (targetError) throw dbError(targetError);
      if (!target || target.member_role === "owner" || memberId === user.id) throw bad("Цьому учаснику не можна змінити роль");
      const { error } = await sb.from("partner_members").update({ member_role: role }).eq("id", target.id);
      if (error) throw dbError(error);
      await audit(user.telegram_id ?? null, "partner_member_role_changed", target.id, { partner_profile_id: profileId, member_role: role });
      return { ok: true };
    }

    case "POST /partner/team/remove": {
      const profileId = uuid(body.profile_id), memberId = uuid(body.user_id);
      await requireApprovedPartnerProfile(profileId, "salon_spa_studio");
      const { data: access, error: accessError } = await sb.from("partner_members")
        .select("member_role,status").eq("partner_profile_id", profileId).eq("user_id", user.id).eq("status", "active").maybeSingle();
      if (accessError) throw dbError(accessError);
      if (!access || !["owner", "manager"].includes(access.member_role)) throw new HttpError(403, "Видаляти учасників може лише власник або менеджер");
      const { data: target, error: targetError } = await sb.from("partner_members")
        .select("id,member_role").eq("partner_profile_id", profileId).eq("user_id", memberId).eq("status", "active").maybeSingle();
      if (targetError) throw dbError(targetError);
      if (!target || target.member_role === "owner" || memberId === user.id) throw bad("Цього учасника не можна видалити");
      if (access.member_role === "manager" && target.member_role !== "member") throw new HttpError(403, "Менеджер може видаляти лише звичайних учасників");
      const { error } = await sb.from("partner_members").update({ status: "removed" }).eq("id", target.id);
      if (error) throw dbError(error);
      // Removing a partner member must also unlink any active specialist profile they own.
      // Otherwise the person disappears from access control but remains visible in the salon team/catalog.
      const { data: targetSpecialist, error: targetSpecialistError } = await sb.from("specialists")
        .select("id").eq("user_id", memberId).eq("is_archived", false).maybeSingle();
      if (targetSpecialistError) throw dbError(targetSpecialistError);
      if (targetSpecialist?.id) {
        const { error: unlinkError } = await sb.from("partner_team_specialists")
          .update({ status: "removed", responded_at: new Date().toISOString() })
          .eq("partner_profile_id", profileId).eq("specialist_id", targetSpecialist.id).eq("status", "active");
        if (unlinkError) throw dbError(unlinkError);
      }
      await audit(user.telegram_id ?? null, "partner_member_removed", target.id, { partner_profile_id: profileId, specialist_unlinked: !!targetSpecialist?.id });
      return { ok: true };
    }

    case "POST /partner/referrals/rotate": {
      const profileId = uuid(body.profile_id);
      await requireApprovedPartnerProfile(profileId);
      const { data: access, error: accessError } = await sb.from("partner_members").select("member_role,status")
        .eq("partner_profile_id", profileId).eq("user_id", user.id).eq("status", "active").maybeSingle();
      if (accessError) throw dbError(accessError);
      if (!access || access.member_role !== "owner") throw new HttpError(403, "Змінювати реферальне посилання може лише власник схваленого профілю");
      const { error: deactivateError } = await sb.from("partner_referral_codes").update({ is_active: false }).eq("partner_profile_id", profileId).eq("is_active", true);
      if (deactivateError) throw dbError(deactivateError);
      const { data: code, error } = await sb.from("partner_referral_codes").insert({ partner_profile_id: profileId, code: newReferralCode(), created_by_user_id: user.id }).select("code").single();
      if (error) throw dbError(error);
      await audit(user.telegram_id ?? null, "partner_referral_code_rotated", profileId, {});
      return { code: code.code, url: "https://masaj-pt.pages.dev/?ref=" + code.code };
    }

    case "GET /admin/referrals": {
      need(user, ["admin"]);
      const [{ data: profiles, error: profileError }, { data: codes, error: codeError }, { data: clicks, error: clickError }] = await Promise.all([
        sb.from("partner_profiles").select("id,display_name,partner_type,owner_user_id,status").order("created_at", { ascending: false }).limit(500),
        sb.from("partner_referral_codes").select("id,partner_profile_id,code,is_active,created_at").limit(1000),
        sb.from("partner_referral_clicks").select("referral_code_id,converted_user_id").limit(10000),
      ]);
      if (profileError) throw dbError(profileError); if (codeError) throw dbError(codeError); if (clickError) throw dbError(clickError);
      const rows = (profiles ?? []).map((profile: Any) => {
        const code = (codes ?? []).find((item: Any) => item.partner_profile_id === profile.id && item.is_active);
        const codeClicks = code ? (clicks ?? []).filter((item: Any) => item.referral_code_id === code.id) : [];
        return { ...profile, code: code?.code ?? null, clicks: codeClicks.length, registrations: codeClicks.filter((item: Any) => item.converted_user_id).length };
      });
      return { referrals: rows };
    }

    case "GET /me": {
      const sp = [...STAFF, "partner"].includes(user.role) ? await mySpecialist(user) : null;
      return { user: { id: user.id, telegram_id: user.telegram_id, full_name: user.full_name, phone: user.phone, phone_verified_at: user.phone_verified_at ?? null, role: user.role, email: user.email ?? null }, specialist_id: sp?.id ?? null };
    }

    case "GET /catalog": {
      const [sp, sv, ss, reviewRows, chargedRows, salonRows, teamRows, salonServiceRows, salonServiceSpecialistRows, brandRows, brandProductRows, centerRows, courseRows, instructorRows, sessionRows, enrollmentRows] = await Promise.all([
        sb.from("specialists").select("id,display_name,bio,experience_years,photo_url,credentials,credentials_media,location_settings").eq("is_active", true).order("display_name"),
        sb.from("services").select("id,title,description,duration_minutes,price").eq("is_active", true).order("title"),
        sb.from("specialist_services").select("specialist_id,service_id,is_active,custom_price,custom_duration_minutes,custom_title,custom_description,equipment_fee,equipment_fee_title").eq("is_active", true),
        sb.from("specialist_reviews").select("specialist_id,rating,comment,created_at").eq("is_published", true).order("created_at",{ascending:false}),
        sb.from("patient_service_equipment_charges").select("specialist_id,service_id").eq("patient_user_id", user.id),
        sb.from("partner_profiles").select("id,display_name,description,location,location_settings,phone,website,public_slug").eq("partner_type","salon_spa_studio").eq("status","approved").eq("is_public",true).order("display_name"),
        sb.from("partner_team_specialists").select("partner_profile_id,specialist_id").eq("status","active"),
        sb.from("partner_salon_services").select("partner_profile_id,service_id,title,description,duration_minutes,price,is_active").eq("is_active",true),
        sb.from("partner_salon_service_specialists").select("partner_profile_id,service_id,specialist_id,custom_price,custom_duration_minutes,is_active").eq("is_active",true),
        sb.from("partner_profiles").select("id,display_name,description,phone,email,website,logo_url,public_slug").eq("partner_type","brand_supplier").eq("status","approved").eq("is_public",true).order("display_name"),
        sb.from("partner_brand_products").select("id,partner_profile_id,name,description,category,price,currency,image_url,product_url,availability").eq("is_active",true).order("created_at",{ascending:false}),
        sb.from("partner_profiles").select("id,display_name,description,location,location_settings,phone,website,public_slug").eq("partner_type","training_center").eq("status","approved").eq("is_public",true).order("display_name"),
        sb.from("training_courses").select("id,partner_profile_id,instructor_id,title,description,curriculum,duration_label,price").eq("status","published").order("title"),
        sb.from("training_center_instructors").select("id,partner_profile_id,full_name,bio,credentials").eq("is_active",true),
        sb.from("training_course_sessions").select("id,course_id,starts_at,ends_at,location,delivery_mode,capacity,status").eq("status","scheduled").gte("starts_at",new Date().toISOString()).order("starts_at"),
        sb.from("training_course_enrollments").select("id,course_id,session_id,status").in("status",["new","approved"]),
      ]);
      for (const result of [sp, sv, ss, reviewRows, chargedRows, salonRows, teamRows, salonServiceRows, salonServiceSpecialistRows, brandRows, brandProductRows, centerRows, courseRows, instructorRows, sessionRows, enrollmentRows]) {
        if (result.error) throw dbError(result.error);
      }
      const activeSpecialistIds = new Set((sp.data ?? []).map((specialist: Any) => specialist.id));
      const activeLinks = (ss.data ?? []).filter((link: Any) => activeSpecialistIds.has(link.specialist_id));
      const linkedIds = new Set(activeLinks.map((link: Any) => link.service_id));
      const visibleServices = (sv.data ?? []).filter((s: Any) => linkedIds.has(s.id));
      const activeServices = new Map(visibleServices.map((s: Any) => [s.id, s]));
      const chargedKeys = new Set((chargedRows.data ?? []).map((x: Any) => `${x.specialist_id}:${x.service_id}`));
      const ratingMap = new Map<string, {sum:number,count:number,latest:Any[]}>();
      for (const review of reviewRows.data ?? []) {
        const row = ratingMap.get(review.specialist_id) ?? {sum:0,count:0,latest:[]};
        row.sum += Number(review.rating); row.count++;
        if (row.latest.length < 2 && review.comment) row.latest.push({rating:review.rating,comment:review.comment,created_at:review.created_at});
        ratingMap.set(review.specialist_id,row);
      }
      const specialists = (sp.data ?? []).map((s: Any) => {
        const links = activeLinks.filter((l: Any) => l.specialist_id === s.id && activeServices.has(l.service_id));
        const rating = ratingMap.get(s.id) ?? {sum:0,count:0};
        return { ...s, rating_average: rating.count ? Math.round(rating.sum / rating.count * 10) / 10 : null, rating_count: rating.count, review_preview: rating.latest,
          credentials_media: (Array.isArray(s.credentials_media) ? s.credentials_media : []).map((x: Any) => ({ ...x, url: sb.storage.from("specialist-assets").getPublicUrl(x.path).data.publicUrl })),
          service_ids: links.map((l: Any) => l.service_id),
          service_options: links.map((l: Any) => {
            const base = activeServices.get(l.service_id) as Any;
            return { ...base, title: l.custom_title ?? base.title, description: l.custom_description ?? base.description,
              price: l.custom_price ?? base.price, duration_minutes: l.custom_duration_minutes ?? base.duration_minutes,
              equipment_fee: chargedKeys.has(`${l.specialist_id}:${l.service_id}`) ? 0 : Number(l.equipment_fee || 0),
              equipment_fee_title: l.equipment_fee_title || "Індивідуальний інвентар" };
          }) };
      });
      const specialistById = new Map(specialists.map((item: Any) => [item.id, item]));
      const salons = (salonRows.data ?? []).map((profile: Any) => {
        const teamIds = new Set((teamRows.data ?? []).filter((link: Any) => link.partner_profile_id === profile.id).map((link: Any) => link.specialist_id));
        const serviceMap = new Map<string, Any>();
        for (const specialistId of teamIds) {
          const specialist = specialistById.get(specialistId) as Any;
          if (!specialist) continue;
          for (const option of specialist.service_options ?? []) {
            const entry = serviceMap.get(option.id) ?? { ...option, specialists: [] };
            entry.specialists.push({ id: specialist.id, display_name: specialist.display_name, photo_url: specialist.photo_url, price: option.price, duration_minutes: option.duration_minutes, equipment_fee: option.equipment_fee, equipment_fee_title: option.equipment_fee_title });
            serviceMap.set(option.id, entry);
          }
        }
        for (const catalogRow of (salonServiceRows.data ?? []).filter((row: Any) => row.partner_profile_id === profile.id && row.is_active)) {
          const base = { id: catalogRow.service_id, title: catalogRow.title, description: catalogRow.description,
            duration_minutes: catalogRow.duration_minutes, price: catalogRow.price };
          const entry: Any = { ...base, specialists: [], salon_profile_id: profile.id, booking_mode: "salon" };
          for (const assignment of (salonServiceSpecialistRows.data ?? []).filter((row: Any) => row.partner_profile_id === profile.id && row.service_id === catalogRow.service_id)) {
            if (!teamIds.has(assignment.specialist_id)) continue;
            const specialist = specialistById.get(assignment.specialist_id) as Any;
            if (!specialist || entry.specialists.some((person: Any) => person.id === specialist.id)) continue;
            entry.specialists.push({
              id: specialist.id, display_name: specialist.display_name, photo_url: specialist.photo_url,
              price: assignment.custom_price ?? base.price, duration_minutes: assignment.custom_duration_minutes ?? base.duration_minutes,
              equipment_fee: 0, equipment_fee_title: "Індивідуальний інвентар",
            });
          }
          serviceMap.set(catalogRow.service_id, entry);
        }
        return { ...profile, service_options: [...serviceMap.values()].filter((service: Any) => service.specialists.length > 0).sort((a: Any,b: Any) => a.title.localeCompare(b.title,"uk")) };
      }).filter((profile: Any) => profile.service_options.length > 0);
      const centerById = new Map((centerRows.data ?? []).map((center: Any) => [center.id, { ...center, courses: [] as Any[] }]));
      const instructorsById = new Map((instructorRows.data ?? []).map((instructor: Any) => [instructor.id, instructor]));
      const sessionCounts = new Map<string, number>();
      for (const enrollment of enrollmentRows.data ?? []) if (enrollment.session_id) sessionCounts.set(enrollment.session_id, (sessionCounts.get(enrollment.session_id) ?? 0) + 1);
      const sessionsByCourse = new Map<string, Any[]>();
      for (const session of sessionRows.data ?? []) {
        const rows = sessionsByCourse.get(session.course_id) ?? [];
        rows.push({ ...session, enrolled_count: sessionCounts.get(session.id) ?? 0, places_left: Math.max(0, Number(session.capacity) - (sessionCounts.get(session.id) ?? 0)) });
        sessionsByCourse.set(session.course_id, rows);
      }
      for (const course of courseRows.data ?? []) {
        const center = centerById.get(course.partner_profile_id) as Any;
        if (!center) continue;
        center.courses.push({ ...course, center_name:center.display_name, center_location:center.location, instructor: course.instructor_id ? instructorsById.get(course.instructor_id) ?? null : null, sessions: sessionsByCourse.get(course.id) ?? [] });
      }
      const trainingCenters = [...centerById.values()].map((center: Any) => ({ ...center, courses: center.courses.filter((course: Any) => course.sessions.length > 0) })).filter((center: Any) => center.courses.length > 0);
      const brandSuppliers = (brandRows.data ?? []).map((brand: Any) => ({ ...brand, products: (brandProductRows.data ?? []).filter((product: Any) => product.partner_profile_id === brand.id) }));
      return { specialists, services: visibleServices, salons, trainingCenters, brandSuppliers };
    }

    case "GET /slots": {
      const date = q.get("date");
      if (!isDate(date)) throw bad("Некоректна дата");
      const { specialist, service } = await loadPair(user, q.get("specialist_id"), q.get("service_id"), q.get("salon_profile_id"));
      const data = await loadAvailability(specialist.id, date, date);
      return { date, slots: slotsFor(date, data, specialist.slot_step_minutes || 30, service.duration_minutes) };
    }

    case "GET /days": {
      const month = q.get("month"); // YYYY-MM
      if (!month || !/^\d{4}-\d{2}$/.test(month)) throw bad("Некоректний місяць");
      const { specialist, service } = await loadPair(user, q.get("specialist_id"), q.get("service_id"), q.get("salon_profile_id"));
      const now = kyivNow();
      let from = month + "-01";
      const last = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).toISOString().slice(0, 10);
      if (from < now.date) from = now.date;
      const to = last < addDays(now.date, MAX_DAYS) ? last : addDays(now.date, MAX_DAYS);
      const available: string[] = [];
      if (from <= to) {
        const data = await loadAvailability(specialist.id, from, to);
        for (let d = from; d <= to; d = addDays(d, 1)) {
          if (slotsFor(d, data, specialist.slot_step_minutes || 30, service.duration_minutes).length) available.push(d);
        }
      }
      return { month, available };
    }

    case "POST /appointments": {
      const date = body.date;
      if (!isDate(date)) throw bad("Некоректна дата");
      const start = timeStr(body.start_time, "початок");
      const fullName = str(body.full_name, 100, "ПІБ", true)!;
      if (fullName.length < 2) throw bad("Вкажіть ПІБ");
      const phone = normalizePhone(str(body.phone, 30, "Телефон", true)!);
      if (!phone) throw bad("Некоректний номер телефону");
      const comment = str(body.comment, 500, "Побажання");
      const { specialist, service } = await loadPair(user, body.specialist_id, body.service_id, body.salon_profile_id);

      const { count: pend, error: pendingCountError } = await sb.from("appointments").select("id", { count: "exact", head: true })
        .eq("patient_user_id", user.id).eq("status", "pending");
      if (pendingCountError) throw dbError(pendingCountError);
      if ((pend ?? 0) >= MAX_PENDING) throw new HttpError(429, `Можна мати не більше ${MAX_PENDING} заявок, що очікують підтвердження`);
      const data = await loadAvailability(specialist.id, date, date);
      const free = slotsFor(date, data, specialist.slot_step_minutes || 30, service.duration_minutes);
      if (!free.includes(start)) throw new HttpError(409, "Цей час уже недоступний, оберіть інший");

      const end = toTime(toMin(start) + service.duration_minutes);
      const { data: created, error } = await sb.rpc("create_appointment_with_equipment_fee", {
        p_patient_user_id: user.id, p_specialist_id: specialist.id, p_service_id: service.id,
        p_appointment_date: date, p_start_time: start, p_end_time: end,
        p_patient_full_name: fullName, p_patient_phone: phone, p_comment: comment,
        p_service_title: service.title, p_service_price: service.price,
        p_service_duration: service.duration_minutes, p_equipment_fee: service.equipment_fee || 0,
        p_equipment_fee_title: service.equipment_fee_title || "Індивідуальний інвентар",
        p_partner_profile_id: body.salon_profile_id ? uuid(body.salon_profile_id) : null,
      }).single();
      if (error) {
        if (error.code === "23P01") throw new HttpError(409, "Цей час щойно забронював інший клієнт");
        throw dbError(error);
      }
      const accountUpdate: Any = { full_name: fullName };
      if (phone !== normalizePhone(String(user.phone ?? ""))) {
        accountUpdate.phone = phone;
        accountUpdate.phone_verified_at = null;
      }
      const { error: accountUpdateError } = await sb.from("users").update(accountUpdate).eq("id", user.id);
      // The appointment is already committed. A secondary profile update must not turn
      // a successful booking into an apparent failure that users may retry and duplicate.
      if (accountUpdateError) console.error("appointment created but patient profile update failed", { appointment_id: created.id, error: accountUpdateError });
      await audit(user.telegram_id, "appointment_created", created.id, { date, start });

      const L = await loadAppointment(created.id);
      if (L?.specialistUser?.id) {
        const specialistBody = `Нова заявка на масаж: ${L.service?.title ?? service.title}. ${fmtDate(date)} о ${start}. Пацієнт: ${fullName}.`;
        const specialistNoticeId = await createInAppNotification({
          recipient_user_id: L.specialistUser.id, notification_type: "appointment_new",
          title: "Нова заявка на запис", body: specialistBody,
          data: { appointment_id: created.id }, dedupe_key: "appointment-new-specialist:" + created.id,
        });
        await sendTrackedTelegramNotification(specialistNoticeId, L.specialistUser.id, "🆕 " + specialistBody, staffKeyboard(created.id));
      }
      const patientBody = `Заявку надіслано майстру. ${fmtDate(date)} о ${start} · ${service.title}.` +
        (Number(created.service_equipment_fee_snapshot || 0) > 0 ? ` Доплата за інвентар: ${created.service_equipment_fee_snapshot} грн (одноразово).` : "");
      const patientNoticeId = await createInAppNotification({
        recipient_user_id: user.id, notification_type: "appointment_submitted",
        title: "Заявку надіслано", body: patientBody,
        data: { appointment_id: created.id }, dedupe_key: "appointment-submitted:" + created.id,
      });
      await sendTrackedTelegramNotification(patientNoticeId, user.id, "🕓 " + patientBody);

      if (body.salon_profile_id) {
        const salonProfileId = uuid(body.salon_profile_id);
        const [salonProfile, salonManagers] = await Promise.all([
          sb.from("partner_profiles").select("id,owner_user_id,display_name").eq("id", salonProfileId).maybeSingle(),
          sb.from("partner_members").select("user_id").eq("partner_profile_id", salonProfileId)
            .eq("status", "active").in("member_role", ["owner", "manager"]),
        ]);
        if (salonProfile.error) console.error("salon booking owner lookup failed", salonProfile.error);
        if (salonManagers.error) console.error("salon booking manager lookup failed", salonManagers.error);
        const recipients = new Set<string>();
        if (salonProfile.data?.owner_user_id) recipients.add(String(salonProfile.data.owner_user_id));
        for (const member of salonManagers.data ?? []) recipients.add(String(member.user_id));
        recipients.delete(user.id);
        if (L?.specialistUser?.id) recipients.delete(String(L.specialistUser.id));
        for (const recipientUserId of recipients) {
          const salonName = salonProfile.data?.display_name || "вашого салону";
          const salonBody = `Нова заявка до салону «${salonName}»: ${service.title}. ${fmtDate(date)} о ${start}. Майстер: ${L?.specialist?.display_name ?? "не вказаний"}.`;
          const salonNoticeId = await createInAppNotification({
            recipient_user_id: recipientUserId, notification_type: "salon_appointment_new",
            title: "Нова заявка до салону", body: salonBody,
            data: { appointment_id: created.id, partner_profile_id: salonProfileId },
            dedupe_key: "salon-appointment-new:" + created.id + ":" + recipientUserId,
          });
          await sendTrackedTelegramNotification(salonNoticeId, recipientUserId, "🏢 " + salonBody);
        }
      }
      return { ok: true, id: created.id };
    }

    case "GET /chat": {
      const appointmentId = uuid(q.get("appointment_id"));
      const L = await chatAppointment(user, appointmentId);
      const { data, error } = await sb.from("appointment_messages").select("id,appointment_id,sender_user_id,body,created_at,read_at")
        .eq("appointment_id", appointmentId).order("created_at", { ascending: true }).limit(300);
      if (error) throw dbError(error);
      const { error: readError } = await sb.from("appointment_messages").update({ read_at: new Date().toISOString() })
        .eq("appointment_id", appointmentId).neq("sender_user_id", user.id).is("read_at", null);
      if (readError) throw dbError(readError);
      const userIds = [...new Set((data ?? []).map((m: Any) => m.sender_user_id))];
      const { data: senders, error: senderError } = userIds.length
        ? await sb.from("users").select("id,full_name,role").in("id", userIds)
        : { data: [], error: null };
      if (senderError) throw dbError(senderError);
      const names = new Map((senders ?? []).map((u: Any) => [u.id, u.full_name || (u.role === "specialist" ? "Спеціаліст" : u.role === "partner" ? "Представник салону" : u.role === "admin" ? "Адміністратор" : "Пацієнт")]));
      const { data: review } = await sb.from("specialist_reviews").select("id")
        .eq("appointment_id", appointmentId).maybeSingle();
      return {
        appointment: { id: L.a.id, status: L.a.status, date: L.a.appointment_date, start_time: hhmm(L.a.start_time),
          service_title: L.service?.title ?? L.a.service_title_snapshot, specialist_name: L.specialist?.display_name,
          patient_name: L.a.patient_full_name, is_patient: L.a.patient_user_id === user.id,
          is_specialist: L.specialist?.user_id === user.id,
          can_close: ["specialist", "partner"].includes(user.role) && (L.specialist?.user_id === user.id || (user.role === "partner" && await canManagePartnerAppointment(user, L.a))),
          chat_closed_at: L.a.chat_closed_at ?? null, chat_delete_at: L.a.chat_delete_at ?? null,
          has_review: !!review },
        messages: (data ?? []).map((m: Any) => ({ ...m, sender_name: names.get(m.sender_user_id) ?? "Користувач", mine: m.sender_user_id === user.id })),
      };
    }

    case "POST /chat/delete": {
      const appointmentId = uuid(body.appointment_id);
      const L = await chatAppointment(user, appointmentId);
      const ownsAsPatient = L.a.patient_user_id === user.id && ["patient","partner","specialist","admin"].includes(user.role);
      const ownsAsSpecialist = L.specialist?.user_id === user.id && ["specialist","partner","admin"].includes(user.role);
      const managesPartnerTeam = user.role === "partner" && await canManagePartnerAppointment(user, L.a);
      if (!ownsAsPatient && !ownsAsSpecialist && !managesPartnerTeam) {
        throw new HttpError(403, "Немає доступу до цього чату");
      }
      if (L.a.status !== "rejected") {
        throw bad("Видалити чат одразу можна лише після відхилення запису спеціалістом");
      }
      const { error: messageError } = await sb.from("appointment_messages").delete().eq("appointment_id", appointmentId);
      if (messageError) throw dbError(messageError);
      const now = new Date().toISOString();
      const { error: updateError } = await sb.from("appointments").update({
        chat_closed_at: L.a.chat_closed_at ?? now,
        chat_delete_at: now,
        chat_closed_by: user.id,
      }).eq("id", appointmentId);
      if (updateError) throw dbError(updateError);
      await audit(user.telegram_id, "appointment_chat_deleted_immediately", appointmentId, {status:L.a.status});
      return {ok:true,deleted:true};
    }

    case "POST /chat/close": {
      if (![ "specialist", "partner" ].includes(user.role)) throw new HttpError(403, "Закрити чат може лише спеціаліст");
      const appointmentId = uuid(body.appointment_id);
      const L = await chatAppointment(user, appointmentId);
      if (L.a.status !== "completed") throw bad("Закрити чат можна лише після завершення запису");
      const { data: review, error: reviewError } = await sb.from("specialist_reviews")
        .select("id").eq("appointment_id", appointmentId).maybeSingle();
      if (reviewError) throw dbError(reviewError);
      if (!review) throw bad("Спочатку дочекайтеся відгуку пацієнта");
      if (L.a.chat_closed_at) throw bad("Цей чат уже закрито");
      const closedAt = new Date();
      const deleteAt = new Date(closedAt.getTime() + 3 * 86400000);
      const { data, error } = await sb.from("appointments").update({
        chat_closed_at: closedAt.toISOString(), chat_delete_at: deleteAt.toISOString(), chat_closed_by: user.id,
      }).eq("id", appointmentId).is("chat_closed_at", null).select("chat_closed_at,chat_delete_at").maybeSingle();
      if (error) throw dbError(error);
      if (!data) throw bad("Цей чат уже закрито");
      await audit(user.telegram_id, "appointment_chat_closed", appointmentId, { delete_at: data.chat_delete_at });
      return { ok: true, ...data };
    }

    case "POST /chat/send": {
      const appointmentId = uuid(body.appointment_id);
      const L = await chatAppointment(user, appointmentId);
      if (L.a.chat_closed_at) throw new HttpError(403, "Чат закритий. Надсилання повідомлень недоступне.");
      const isAppointmentParticipant = L.a.patient_user_id === user.id || L.specialist?.user_id === user.id;
      if (user.role === "admin" && !isAppointmentParticipant) {
        throw new HttpError(403, "Адміністратор може писати лише в чатах записів, учасником яких він є");
      }
      const message = str(body.message, 2000, "Повідомлення", true)?.trim();
      if (!message) throw bad("Напишіть повідомлення");
      if (message.length > 2000) throw bad("Повідомлення має бути не довше 2000 символів");
      const since = new Date(Date.now() - 60000).toISOString();
      const { count } = await sb.from("appointment_messages").select("id", { count: "exact", head: true })
        .eq("sender_user_id", user.id).gte("created_at", since);
      if ((count ?? 0) >= 30) throw new HttpError(429, "Зачекайте хвилину перед наступними повідомленнями");
      const { data, error } = await sb.from("appointment_messages")
        .insert({ appointment_id: appointmentId, sender_user_id: user.id, body: message })
        .select("id,appointment_id,sender_user_id,body,created_at,read_at").single();
      if (error) throw dbError(error);
      const patientSending = L.a.patient_user_id === user.id;
      const recipientUserId = patientSending ? L.specialistUser?.id : L.patient?.id;
      if (recipientUserId) {
        const recipientPlace = patientSending ? "Кабінет → Заявки" : "Мої записи";
        const chatBody = `Нове повідомлення щодо запису на ${fmtDate(L.a.appointment_date)} о ${hhmm(L.a.start_time)}. Відкрийте ${recipientPlace} → Чат.`;
        const chatNoticeId = await createInAppNotification({
          recipient_user_id: recipientUserId, notification_type: "appointment_chat_message",
          title: "Нове повідомлення в чаті запису", body: chatBody,
          data: { appointment_id: appointmentId, message_id: data.id },
          dedupe_key: "appointment-chat-message:" + data.id,
        });
        await sendTrackedTelegramNotification(chatNoticeId, recipientUserId, "💬 " + chatBody);
      }
      await audit(user.telegram_id, "appointment_chat_message_sent", appointmentId, { message_length: message.length });
      return { message: { ...data, sender_name: user.full_name || (patientSending ? "Пацієнт" : user.role === "partner" ? "Представник салону" : "Спеціаліст"), mine: true } };
    }

    case "GET /appointments/mine": {
      const offset = Math.max(0, Math.min(1000000, Number.parseInt(q.get("offset") ?? "0", 10) || 0));
      const { data, error } = await sb.from("appointments").select("id,status,rejection_reason,chat_closed_at,appointment_date,start_time,service_id,specialist_id,service_title_snapshot,service_price_snapshot,comment,reschedule_status,reschedule_requested_by,reschedule_proposed_date,reschedule_proposed_start_time,reschedule_recipient_user_id").eq("patient_user_id", user.id)
        .order("appointment_date", { ascending: false }).order("start_time", { ascending: false }).range(offset, offset + 49);
      if (error) throw dbError(error);
      const specialistIds = [...new Set((data ?? []).map((r: Any) => r.specialist_id))];
      let visibleSpecialistIds = new Set<string>();
      if (specialistIds.length) {
        const { data: visibleSpecialists, error: visibleSpecialistsError } = await sb.from("specialists").select("id").in("id", specialistIds).eq("is_archived", false);
        if (visibleSpecialistsError) throw dbError(visibleSpecialistsError);
        visibleSpecialistIds = new Set((visibleSpecialists ?? []).map((s: Any) => s.id));
      }
      const rows = await enrich((data ?? []).filter((r: Any) => visibleSpecialistIds.has(r.specialist_id)));
      const unread = await unreadChatCounts(rows.map((r) => r.id), user.id);
      const { data: reviews } = await sb.from("specialist_reviews").select("appointment_id,rating,comment").eq("patient_user_id", user.id);
      const reviewMap = new Map((reviews ?? []).map((r: Any) => [r.appointment_id,r]));
      return {
        has_more: (data ?? []).length === 50,
        next_offset: offset + (data ?? []).length,
        appointments: rows.map((r) => ({
          id: r.id, status: r.status, rejection_reason: r.rejection_reason,
          chat_closed_at: r.chat_closed_at ?? null,
          date: r.appointment_date, start_time: hhmm(r.start_time), end_time: hhmm(r.end_time),
          service_title: r.service_title, price: r.service_price, specialist_name: r.specialist_name,
          comment: r.comment, chat_unread: unread.get(r.id) ?? 0,
          review: reviewMap.get(r.id) ?? null,
          can_review: r.status === "completed" && !reviewMap.has(r.id),
          can_cancel: ["pending", "confirmed"].includes(r.status) && minutesUntil(r.appointment_date, r.start_time) >= CANCEL_MIN_HOURS * 60,
          can_request_reschedule: r.patient_user_id === user.id && ["pending", "confirmed"].includes(r.status) && minutesUntil(r.appointment_date, r.start_time) > CANCEL_MIN_HOURS * 60 && r.reschedule_status !== "pending",
          reschedule_request: ["pending", "confirmed"].includes(r.status) && r.reschedule_status ? {
            status: r.reschedule_status, requested_by: r.reschedule_requested_by,
            proposed_date: r.reschedule_proposed_date,
            proposed_start_time: r.reschedule_proposed_start_time ? hhmm(r.reschedule_proposed_start_time) : null,
            is_recipient: r.reschedule_recipient_user_id === user.id,
          } : null,
        })),
      };
    }

    case "GET /appointments/reschedule-slots": {
      const id = uuid(q.get("appointment_id"));
      const date = q.get("date");
      if (!isDate(date)) throw bad("Некоректна дата");
      const L = await loadAppointment(id);
      if (!L) throw new HttpError(404, "Запис не знайдено");
      const patientAccess = user.role !== "specialist" && L.a.patient_user_id === user.id;
      const specialistAccess = ["specialist", "partner"].includes(user.role) && L.specialist?.user_id === user.id;
      const managerAccess = user.role === "admin" || (user.role === "partner" && await canManagePartnerAppointment(user, L.a));
      if (!patientAccess && !specialistAccess && !managerAccess) throw new HttpError(403, "Немає доступу до цього запису");
      if (!["pending", "confirmed"].includes(L.a.status)) throw bad("Цей запис уже не можна переносити");
      if (patientAccess && minutesUntil(L.a.appointment_date, L.a.start_time) <= CANCEL_MIN_HOURS * 60) throw bad("Пацієнт може запропонувати перенесення лише якщо до початку запису залишається більше ніж 2 години");
      const { data: specialist, error: specialistError } = await sb.from("specialists").select("id,slot_step_minutes").eq("id", L.a.specialist_id).eq("is_active", true).maybeSingle();
      if (specialistError) throw dbError(specialistError);
      if (!specialist) throw bad("Спеціаліст тимчасово не приймає записи");
      const duration = Number(L.a.service_duration_snapshot ?? L.service?.duration_minutes);
      if (!Number.isInteger(duration) || duration < 5 || duration > 480) throw bad("Не вдалося визначити тривалість послуги");
      const availability = await loadAvailability(specialist.id, date, date);
      availability.apps = availability.apps.filter((a: Any) => a.id !== id);
      return { date, slots: slotsFor(date, availability, specialist.slot_step_minutes || 30, duration) };
    }

    case "POST /appointments/reschedule": {
      throw new HttpError(410, "Одностороннє перенесення вимкнено. Надішліть запит і дочекайтеся згоди іншої сторони.");
    }

    case "POST /appointments/reschedule-request": {
      const id = uuid(body.id);
      const date = body.date;
      if (!isDate(date)) throw bad("Некоректна дата");
      const start = timeStr(body.start_time, "початок");
      const L = await loadAppointment(id);
      if (!L) throw new HttpError(404, "Запис не знайдено");
      const patientAccess = user.role !== "specialist" && L.a.patient_user_id === user.id;
      const specialistAccess = ["specialist", "partner"].includes(user.role) && L.specialist?.user_id === user.id;
      const managerAccess = user.role === "admin" || (user.role === "partner" && await canManagePartnerAppointment(user, L.a));
      if (!patientAccess && !specialistAccess && !managerAccess) throw new HttpError(403, "Немає доступу до цього запису");
      if (!["pending", "confirmed"].includes(L.a.status)) throw bad("Цей запис уже не можна переносити");
      if (patientAccess && minutesUntil(L.a.appointment_date, L.a.start_time) <= CANCEL_MIN_HOURS * 60) throw bad("Пацієнт може запропонувати перенесення лише якщо до початку запису залишається більше ніж 2 години");
      if (L.a.reschedule_status === "pending") throw new HttpError(409, "За цим записом уже очікує відповідь на запит про перенесення");
      if (date === L.a.appointment_date && start === hhmm(L.a.start_time)) throw bad("Оберіть інший час");
      const { data: specialist, error: specialistError } = await sb.from("specialists").select("id,slot_step_minutes").eq("id", L.a.specialist_id).eq("is_active", true).maybeSingle();
      if (specialistError) throw dbError(specialistError);
      if (!specialist) throw bad("Спеціаліст тимчасово не приймає записи");
      const duration = Number(L.a.service_duration_snapshot ?? L.service?.duration_minutes);
      if (!Number.isInteger(duration) || duration < 5 || duration > 480) throw bad("Не вдалося визначити тривалість послуги");
      const availability = await loadAvailability(specialist.id, date, date);
      availability.apps = availability.apps.filter((a: Any) => a.id !== id);
      const free = slotsFor(date, availability, specialist.slot_step_minutes || 30, duration);
      if (!free.includes(start)) throw new HttpError(409, "Цей час уже недоступний. Оновіть список вільного часу");
      const end = toTime(toMin(start) + duration);
      const requestedBy = patientAccess ? "patient" : "specialist";
      const recipientId = patientAccess ? L.specialist?.user_id : L.a.patient_user_id;
      const patch = {
        reschedule_status: "pending",
        reschedule_requested_by: requestedBy,
        reschedule_requested_by_user_id: user.id,
        reschedule_recipient_user_id: recipientId,
        reschedule_original_date: L.a.appointment_date,
        reschedule_original_start_time: L.a.start_time,
        reschedule_proposed_date: date,
        reschedule_proposed_start_time: start,
        reschedule_proposed_end_time: end,
        reschedule_requested_at: new Date().toISOString(),
        reschedule_responded_at: null,
      };
      let update = sb.from("appointments").update(patch)
        .eq("id", id).eq("appointment_date", L.a.appointment_date)
        .eq("start_time", L.a.start_time).in("status", ["pending", "confirmed"])
        .or("reschedule_status.is.null,reschedule_status.neq.pending");
      const { data: saved, error } = await update.select("id").maybeSingle();
      if (error) throw dbError(error);
      if (!saved) throw new HttpError(409, "Запис уже має активний запит або змінився. Оновіть сторінку");
      const actor = requestedBy;
      await audit(user.telegram_id, "appointment_reschedule_requested_by_" + actor, id, {
        from_date: L.a.appointment_date, from_time: hhmm(L.a.start_time), to_date: date, to_time: start,
      });
      const notificationTitle = patientAccess ? "Запит на перенесення запису" : "Спеціаліст пропонує інший час";
      const notificationBody = patientAccess
        ? "Пацієнт пропонує перенести запис на " + fmtDate(date) + " о " + start + ". Відкрийте кабінет, щоб погодити або відхилити."
        : "Спеціаліст пропонує перенести ваш запис на " + fmtDate(date) + " о " + start + ". Відкрийте «Мої записи», щоб погодити або відхилити.";
      const dedupeKey = "appointment-reschedule-request:" + id + ":" + patch.reschedule_requested_at;
      const notificationId = await createInAppNotification({
        recipient_user_id: recipientId,
        notification_type: "appointment_reschedule_requested",
        title: notificationTitle, body: notificationBody,
        data: { appointment_id: id, date, start_time: start, requested_by: requestedBy },
        dedupe_key: dedupeKey,
      });
      await sendTrackedTelegramNotification(notificationId, recipientId, "🔔 " + notificationBody);
      if (patientAccess) {
        await notifySalonTeamForAppointment(
          L.a, "salon_appointment_reschedule_requested", "Запит на перенесення запису",
          `Пацієнт пропонує перенести запис на ${fmtDate(date)} о ${start}.`,
          "salon-appointment-reschedule-request:" + id + ":" + patch.reschedule_requested_at,
          [user.id, L.specialist?.user_id],
        );
      }
      return { ok: true, status: "pending", notification_created: !!notificationId };
    }

    case "POST /appointments/reschedule-request/respond": {
      const id = uuid(body.id);
      const decision = body.decision === "accept" ? "accept" : body.decision === "reject" ? "reject" : null;
      if (!decision) throw bad("Некоректна відповідь");
      const { data: row, error: rowError } = await sb.from("appointments").select("*").eq("id", id).maybeSingle();
      if (rowError) throw dbError(rowError);
      if (!row) throw new HttpError(404, "Запис не знайдено");
      const L = await loadAppointment(id);
      if (!L) throw new HttpError(404, "Запис не знайдено");
      const patientAccess = user.role !== "specialist" && row.patient_user_id === user.id;
      const specialistAccess = ["specialist", "partner"].includes(user.role) && L.specialist?.user_id === user.id;
      const managerAccess = user.role === "partner" && await canManagePartnerAppointment(user, row);
      if (!patientAccess && !specialistAccess && !managerAccess) throw new HttpError(403, "Немає доступу до цього запиту");
      const managerRespondingForSpecialist = managerAccess
        && row.reschedule_requested_by === "patient"
        && row.reschedule_recipient_user_id === L.specialist?.user_id;
      const isActualRecipient = row.reschedule_recipient_user_id === user.id;
      if (row.reschedule_status !== "pending" || (!isActualRecipient && !managerRespondingForSpecialist))
        throw new HttpError(409, "Цей запит уже оброблено або він адресований іншому користувачу");
      if (!["pending", "confirmed"].includes(row.status)) throw bad("Запис уже не можна переносити");
      
      if (row.appointment_date !== row.reschedule_original_date || hhmm(row.start_time) !== hhmm(row.reschedule_original_start_time)) throw new HttpError(409, "Початковий запис уже змінився");
      if (decision === "reject") {
        const { data: rejected, error } = await sb.from("appointments").update({
          reschedule_status: "rejected", reschedule_responded_at: new Date().toISOString(),
        }).eq("id", id).eq("reschedule_status", "pending").eq("reschedule_recipient_user_id", row.reschedule_recipient_user_id).select("id").maybeSingle();
        if (error) throw dbError(error);
        if (!rejected) throw new HttpError(409, "Запит уже оброблено");
        await audit(user.telegram_id, "appointment_reschedule_rejected", id, { proposed_date: row.reschedule_proposed_date, proposed_time: hhmm(row.reschedule_proposed_start_time) });
        const requesterId = row.reschedule_requested_by_user_id;
        const rejectedTitle = "Перенесення запису відхилено";
        const rejectedBody = "Вашу пропозицію щодо перенесення запису відхилено. Поточний час запису не змінився.";
        const rejectedNoticeId = await createInAppNotification({
          recipient_user_id: requesterId, notification_type: "appointment_reschedule_rejected",
          title: rejectedTitle, body: rejectedBody,
          data: { appointment_id: id, proposed_date: row.reschedule_proposed_date, proposed_start_time: hhmm(row.reschedule_proposed_start_time) },
          dedupe_key: "appointment-reschedule-rejected:" + id + ":" + (row.reschedule_requested_at || row.reschedule_proposed_date + ":" + row.reschedule_proposed_start_time),
        });
        await sendTrackedTelegramNotification(rejectedNoticeId, requesterId, "❌ " + rejectedBody);
        await notifySalonTeamForAppointment(
          row, "salon_appointment_reschedule_rejected", "Перенесення запису відхилено",
          "Запит на перенесення запису відхилено. Поточний час запису не змінився.",
          "salon-appointment-reschedule-rejected:" + id + ":" + (row.reschedule_requested_at || row.reschedule_proposed_date + ":" + row.reschedule_proposed_start_time),
          [user.id, L.specialist?.user_id, requesterId],
        );
        return { ok: true, status: "rejected", notification_created: !!rejectedNoticeId };
      }
      const date = row.reschedule_proposed_date;
      const start = hhmm(row.reschedule_proposed_start_time);
      const { data: specialist, error: specialistError } = await sb.from("specialists").select("id,slot_step_minutes").eq("id", row.specialist_id).eq("is_active", true).maybeSingle();
      if (specialistError) throw dbError(specialistError);
      if (!specialist) throw bad("Спеціаліст тимчасово не приймає записи");
      const duration = Number(row.service_duration_snapshot ?? L.service?.duration_minutes);
      if (!Number.isInteger(duration) || duration < 5 || duration > 480) throw bad("Не вдалося визначити тривалість послуги");
      const availability = await loadAvailability(specialist.id, date, date);
      availability.apps = availability.apps.filter((a: Any) => a.id !== id);
      const free = slotsFor(date, availability, specialist.slot_step_minutes || 30, duration);
      if (!free.includes(start)) throw new HttpError(409, "Запропонований час уже недоступний. Попросіть надіслати нову пропозицію");
      const { data: accepted, error: acceptError } = await sb.rpc("accept_appointment_reschedule_request", {
        p_appointment_id: id, p_actor_user_id: row.reschedule_recipient_user_id,
      });
      if (acceptError) {
        if (acceptError.code === "23P01") throw new HttpError(409, "Цей час щойно зайняв інший клієнт");
        throw dbError(acceptError);
      }
      await audit(user.telegram_id, "appointment_reschedule_accepted", id, {
        from_date: row.appointment_date, from_time: hhmm(row.start_time), to_date: date, to_time: start,
      });
      const acceptedBody = "Перенесення запису погоджено. Новий час: " + fmtDate(date) + " о " + start + ".";
      const noticeTargets = [
        { id: row.patient_user_id, telegram: L.patient?.telegram_id },
        { id: L.specialist?.user_id, telegram: L.specialistUser?.telegram_id },
      ].filter((target, index, all) => target.id && all.findIndex((item) => item.id === target.id) === index);
      const acceptedNotices = await Promise.all(noticeTargets.map(async (target) => {
        const noticeId = await createInAppNotification({
          recipient_user_id: target.id, notification_type: "appointment_reschedule_accepted",
          title: "Перенесення запису погоджено", body: acceptedBody,
          data: { appointment_id: id, date, start_time: start },
          dedupe_key: "appointment-reschedule-accepted:" + id + ":" + (row.reschedule_requested_at || date + ":" + start) + ":" + target.id,
        });
        await sendTrackedTelegramNotification(noticeId, target.id, "✅ " + acceptedBody);
        return !!noticeId;
      }));
      await notifySalonTeamForAppointment(
        row, "salon_appointment_reschedule_accepted", "Перенесення запису погоджено",
        "Новий час запису: " + fmtDate(date) + " о " + start + ".",
        "salon-appointment-reschedule-accepted:" + id + ":" + (row.reschedule_requested_at || date + ":" + start),
        [user.id, L.specialist?.user_id, row.patient_user_id],
      );
      return { ok: true, status: "accepted", appointment: accepted, notifications_created: acceptedNotices.filter(Boolean).length };
    }

    case "POST /appointments/cancel": {
      const id = uuid(body.id);
      const L = await loadAppointment(id);
      if (!L || L.a.patient_user_id !== user.id) throw new HttpError(404, "Запис не знайдено");
      if (!["pending", "confirmed"].includes(L.a.status)) throw bad("Цей запис не можна скасувати");
      if (minutesUntil(L.a.appointment_date, L.a.start_time) < CANCEL_MIN_HOURS * 60) {
        throw bad(`Скасувати можна не пізніше ніж за ${CANCEL_MIN_HOURS} год до початку. Зв'яжіться з майстром.`);
      }
      const { data, error } = await sb.from("appointments").update({ status: "cancelled", reschedule_status: L.a.reschedule_status === "pending" ? "rejected" : L.a.reschedule_status, reschedule_responded_at: L.a.reschedule_status === "pending" ? new Date().toISOString() : L.a.reschedule_responded_at })
        .eq("id", id).in("status", ["pending", "confirmed"]).select().maybeSingle();
      if (error) throw dbError(error);
      if (!data) throw bad("Цей запис не можна скасувати");
      await audit(user.telegram_id, "appointment_cancelled_by_patient", id, {});
      if (L.specialistUser?.id) {
        const cancelBody = `Пацієнт скасував запис на ${fmtDate(L.a.appointment_date)} о ${hhmm(L.a.start_time)} · ${L.service?.title ?? "Послуга"}.`;
        const cancelNoticeId = await createInAppNotification({
          recipient_user_id: L.specialistUser.id, notification_type: "appointment_cancelled",
          title: "Пацієнт скасував запис", body: cancelBody,
          data: { appointment_id: id }, dedupe_key: "appointment-cancelled:" + id,
        });
        await sendTrackedTelegramNotification(cancelNoticeId, L.specialistUser.id, "⚠️ " + cancelBody);
      }
      await notifySalonTeamForAppointment(
        L.a, "salon_appointment_cancelled", "Пацієнт скасував запис",
        `Пацієнт скасував запис на ${fmtDate(L.a.appointment_date)} о ${hhmm(L.a.start_time)} · ${L.service?.title ?? "Послуга"}.`,
        "salon-appointment-cancelled:" + id,
        [user.id, L.specialist?.user_id],
      );
      return { ok: true };
    }

    // ----- staff -----
    case "GET /staff/appointments": {
      need(user, [...STAFF, "partner"]);
      const today = kyivNow().date;
      const past = q.get("when") === "past";
      const offset = Math.max(0, Math.min(1000000, Number.parseInt(q.get("offset") ?? "0", 10) || 0));
      let qb = sb.from("appointments").select("*");
      let partnerAllowedIds: string[] = [];
      if (user.role === "specialist" || user.role === "partner") {
        const own = ["specialist", "partner"].includes(user.role) ? await mySpecialist(user) : null;
        if (user.role === "specialist" && !own) throw new HttpError(404, "Профіль спеціаліста не знайдено");
        const managedIds = await partnerAppointmentSpecialistIds(user);
        const allowedIds = [...new Set([...(own ? [own.id] : []), ...managedIds])];
        if (user.role === "partner") partnerAllowedIds = allowedIds;
        if (!allowedIds.length) return { appointments: [], has_more: false, next_offset: offset };
        qb = qb.in("specialist_id", allowedIds);
        if (q.get("specialist_id")) {
          const requested = user.role === "partner" ? uuid(q.get("specialist_id")) : await targetSpecialistId(user, q.get("specialist_id"));
          if (!allowedIds.includes(requested)) throw new HttpError(403, "Немає доступу до цього спеціаліста");
          qb = qb.eq("specialist_id", requested);
        }
      } else if (user.role === "admin" && q.get("specialist_id")) {
        const sid = await targetSpecialistId(user, q.get("specialist_id"));
        qb = qb.eq("specialist_id", sid);
      }
      const st = q.get("status");
      if (st && ["pending", "confirmed", "rejected", "cancelled"].includes(st)) qb = qb.eq("status", st);
      qb = past ? qb.lt("appointment_date", today) : qb.gte("appointment_date", today);
      const { data, error } = await qb.order("appointment_date", { ascending: !past }).order("start_time", { ascending: !past }).order("id", { ascending: true }).range(offset, offset + 199);
      if (error) throw dbError(error);
      const rows = await enrich(data ?? []);
      const unread = await unreadChatCounts(rows.map((r) => r.id), user.id);
      const reviewIds = rows.length ? await sb.from("specialist_reviews").select("appointment_id").in("appointment_id", rows.map((r) => r.id)) : {data:[],error:null};
      if (reviewIds.error) throw dbError(reviewIds.error);
      const reviewed = new Set((reviewIds.data ?? []).map((r: Any) => r.appointment_id));
      const patientIds = [...new Set(rows.map((r: Any) => r.patient_user_id).filter(Boolean))];
      const patientReviewsResult = patientIds.length ? await sb.from("patient_reviews").select("appointment_id,patient_user_id,rating,comment,created_at").in("patient_user_id", patientIds) : {data:[],error:null};
      if (patientReviewsResult.error) throw dbError(patientReviewsResult.error);
      const patientRatingMap = new Map<string,{sum:number,count:number}>();
      for (const review of patientReviewsResult.data ?? []) {
        const rating = patientRatingMap.get(review.patient_user_id) ?? {sum:0,count:0};
        rating.sum += Number(review.rating); rating.count++; patientRatingMap.set(review.patient_user_id,rating);
      }
      const appointmentPatientReviewMap = new Map((patientReviewsResult.data ?? []).map((r: Any) => [r.appointment_id,r]));
      return {
        has_more: (data ?? []).length === 200,
        next_offset: offset + (data ?? []).length,
        appointments: rows.map((r) => ({
          id: r.id, status: r.status, date: r.appointment_date, start_time: hhmm(r.start_time), end_time: hhmm(r.end_time),
          patient_user_id: r.patient_user_id,
          patient_full_name: r.patient_full_name, patient_phone: r.patient_phone, comment: r.comment,
          patient_rating: patientRatingMap.get(r.patient_user_id)?.count ? Math.round(patientRatingMap.get(r.patient_user_id)!.sum / patientRatingMap.get(r.patient_user_id)!.count * 10) / 10 : null,
          patient_rating_count: patientRatingMap.get(r.patient_user_id)?.count ?? 0,
          patient_review: appointmentPatientReviewMap.get(r.id) ?? null,
          can_rate_patient: r.status === "completed" && !appointmentPatientReviewMap.has(r.id),
          rejection_reason: r.rejection_reason, service_title: r.service_title, specialist_name: r.specialist_name,
          chat_closed_at: r.chat_closed_at ?? null, has_review: reviewed.has(r.id), chat_unread: unread.get(r.id) ?? 0,
          can_request_reschedule: (user.role === "specialist" || (user.role === "partner" && partnerAllowedIds.includes(r.specialist_id)) || (user.role === "admin" && (r.patient_user_id !== user.id || minutesUntil(r.appointment_date, r.start_time) > CANCEL_MIN_HOURS * 60))) && ["pending", "confirmed"].includes(r.status) && r.reschedule_status !== "pending",
          reschedule_request: ["pending", "confirmed"].includes(r.status) && r.reschedule_status ? {
            status: r.reschedule_status, requested_by: r.reschedule_requested_by,
            proposed_date: r.reschedule_proposed_date,
            proposed_start_time: r.reschedule_proposed_start_time ? hhmm(r.reschedule_proposed_start_time) : null,
            is_recipient: r.reschedule_recipient_user_id === user.id || (user.role === "partner" && r.reschedule_requested_by === "patient" && partnerAllowedIds.includes(r.specialist_id)),
          } : null,
        })),
      };
    }

    case "POST /staff/decide": {
      need(user, [...STAFF, "partner"]);
      const decision = body.decision === "confirm" ? "confirm" : body.decision === "reject" ? "reject" : null;
      if (!decision) throw bad("Некоректна дія");
      const appointmentId = uuid(body.id);
      const loaded = await loadAppointment(appointmentId);
      if (!loaded) throw new HttpError(404, "Заявку не знайдено");
      if (await canManagePartnerAppointment(user, loaded.a)) {
        if (loaded.a.status !== "pending") throw new HttpError(409, "Заявку вже оброблено");
        const status = decision === "confirm" ? "confirmed" : "rejected";
        const reason = str(body.reason, 300, "Причина");
        const { data, error } = await sb.from("appointments").update({
          status, rejection_reason: decision === "reject" ? reason : null, decided_by: user.id,
        }).eq("id", appointmentId).eq("status", "pending").select("*").maybeSingle();
        if (error) throw dbError(error);
        if (!data) throw new HttpError(409, "Заявку вже оброблено");
        await audit(user.telegram_id ?? null, decision === "confirm" ? "partner_team_appointment_confirmed" : "partner_team_appointment_rejected", appointmentId, { specialist_id: loaded.a.specialist_id, reason });
        if (loaded.patient?.id) {
          const when = `${fmtDate(data.appointment_date)} о ${hhmm(data.start_time)}`;
          const noticeTitle = decision === "confirm" ? "Запис підтверджено" : "Запис відхилено";
          const noticeBody = decision === "confirm"
            ? `Ваш запис підтверджено! Чекаємо на вас ${when}. ${loaded.service?.title ?? ""} · ${loaded.specialist?.display_name ?? ""}`
            : `На жаль, ваш запис на ${when} відхилено.` + (reason ? ` Причина: ${reason}` : "");
          const noticeId = await createInAppNotification({
            recipient_user_id: loaded.patient.id, notification_type: decision === "confirm" ? "appointment_confirmed" : "appointment_rejected",
            title: noticeTitle, body: noticeBody, data: { appointment_id: appointmentId, status },
            dedupe_key: "appointment-decision:" + appointmentId + ":" + status,
          });
          await sendTrackedTelegramNotification(noticeId, loaded.patient.id, (decision === "confirm" ? "✅ " : "❌ ") + noticeBody);
        }
        await notifySalonTeamForAppointment(
          data,
          decision === "confirm" ? "salon_appointment_confirmed" : "salon_appointment_rejected",
          decision === "confirm" ? "Запис підтверджено" : "Запис відхилено",
          decision === "confirm"
            ? `Запис підтверджено на ${fmtDate(data.appointment_date)} о ${hhmm(data.start_time)}.`
            : `Запис на ${fmtDate(data.appointment_date)} о ${hhmm(data.start_time)} відхилено.` + (reason ? ` Причина: ${reason}` : ""),
          "salon-appointment-decision:" + appointmentId + ":" + status,
          [user.id, loaded.specialist?.user_id, loaded.patient?.id],
        );
        return { ok: true };
      }
      const res = await decideAppointment(user, appointmentId, decision, str(body.reason, 300, "Причина"));
      if (!res.ok) throw new HttpError(409, res.error);
      return { ok: true };
    }

    case "GET /staff/services": {
      need(user, [...STAFF, "partner"]);
      const sid = await targetPersonalServiceSpecialistId(user, q.get("specialist_id"));
      const { data, error } = await sb.from("specialist_services").select("service_id,is_active,custom_price,custom_duration_minutes,custom_title,custom_description,equipment_fee,equipment_fee_title,services(id,title,description,duration_minutes,price,is_active)")
        .eq("specialist_id",sid).order("created_at");
      if(error) throw dbError(error);
      return { services: (data ?? []).map((x:Any)=>({...x.services, id:x.service_id, title:x.custom_title ?? x.services.title,
        description:x.custom_description ?? x.services.description, is_available:x.is_active,
        price:x.custom_price ?? x.services.price, duration_minutes:x.custom_duration_minutes ?? x.services.duration_minutes,
        custom_price:x.custom_price, custom_duration_minutes:x.custom_duration_minutes,
        equipment_fee:Number(x.equipment_fee || 0), equipment_fee_title:x.equipment_fee_title || "Індивідуальний інвентар"})) };
    }
    case "POST /staff/service": {
      need(user, [...STAFF, "partner"]);
      const sid = await targetPersonalServiceSpecialistId(user, body.specialist_id);
      const title = str(body.title,120,"Назва",true)!;
      const description = str(body.description,1000,"Опис");
      const duration = intIn(body.duration_minutes,5,480,"Тривалість");
      const price = Number(body.price);
      if(!Number.isFinite(price)||price<0||price>1000000) throw bad("Некоректна ціна");
      const {data:existingLinks,error:duplicateCheckError}=await sb.from("specialist_services")
        .select("custom_title,services(title)").eq("specialist_id",sid);
      if(duplicateCheckError) throw dbError(duplicateCheckError);
      const duplicateWarning=(existingLinks ?? []).some((link: Any) =>
        String(link.custom_title ?? link.services?.title ?? "").trim().toLocaleLowerCase("uk-UA") === title.trim().toLocaleLowerCase("uk-UA"));
      const equipmentEnabled = body.equipment_enabled === true;
      const equipmentFee = equipmentEnabled ? Number(body.equipment_fee ?? 0) : 0;
      if (!Number.isFinite(equipmentFee) || equipmentFee < 0 || equipmentFee > 1000000) throw bad("Некоректна доплата за інвентар");
      const equipmentTitle = equipmentEnabled ? (str(body.equipment_fee_title,120,"Назва інвентарю") || "Індивідуальний інвентар") : "Індивідуальний інвентар";
      const {data:service,error:se}=await sb.from("services").insert({title,description,duration_minutes:duration,price,is_active:true}).select("id").single();
      if(se) throw dbError(se);
      const {error:le}=await sb.from("specialist_services").insert({specialist_id:sid,service_id:service.id,is_active:true,equipment_fee:equipmentFee,equipment_fee_title:equipmentTitle});
      if(le) { await sb.from("services").delete().eq("id",service.id); throw dbError(le); }
      await audit(user.telegram_id,"specialist_service_created",service.id,{title});
      return {ok:true,id:service.id,duplicate_warning:duplicateWarning};
    }
    case "POST /staff/service/update": {
      need(user, [...STAFF, "partner"]);
      const sid=await targetPersonalServiceSpecialistId(user,body.specialist_id), serviceId=uuid(body.service_id);
      const patch:Any={};
      if(body.is_active!==undefined) patch.is_active=body.is_active===true;
      if(body.price!==undefined) { const p=Number(body.price); if(!Number.isFinite(p)||p<0||p>1000000) throw bad("Некоректна ціна"); patch.custom_price=p; }
      if(body.duration_minutes!==undefined) patch.custom_duration_minutes=intIn(body.duration_minutes,5,480,"Тривалість");
      if(body.title!==undefined) patch.custom_title=str(body.title,120,"Назва",true);
      if(body.description!==undefined) patch.custom_description=str(body.description,1000,"Опис");
      if(body.equipment_fee!==undefined) { const fee=Number(body.equipment_fee); if(!Number.isFinite(fee)||fee<0||fee>1000000) throw bad("Некоректна доплата"); patch.equipment_fee=fee; }
      if(body.equipment_fee_title!==undefined) patch.equipment_fee_title=str(body.equipment_fee_title,120,"Назва інвентарю");
      const {data,error}=await sb.from("specialist_services").update(patch).eq("specialist_id",sid).eq("service_id",serviceId).select("service_id").maybeSingle();
      if(error) throw dbError(error); if(!data) throw new HttpError(404,"Послугу спеціаліста не знайдено");
      await audit(user.telegram_id,"specialist_service_updated",serviceId,patch);
      return {ok:true};
    }
    case "POST /staff/service/delete": {
      need(user, [...STAFF, "partner"]);
      const sid=await targetPersonalServiceSpecialistId(user,body.specialist_id), serviceId=uuid(body.service_id);
      const {data,error}=await sb.rpc("remove_specialist_service",{p_specialist_id:sid,p_service_id:serviceId});
      if(error) {
        if(error.code==="P0002") throw new HttpError(404,"Послугу спеціаліста не знайдено");
        throw dbError(error);
      }
      await audit(user.telegram_id,"specialist_service_removed",serviceId,data ?? {});
      return {ok:true,...(data ?? {})};
    }

    case "GET /staff/schedule": {
      need(user, [...STAFF, "partner"]);
      const sid = await targetSpecialistId(user, q.get("specialist_id"));
      const [w, o, ob] = await Promise.all([
        sb.from("work_schedule_intervals").select("id,day_of_week,start_time,end_time,is_active").eq("specialist_id", sid).order("day_of_week").order("start_time"),
        sb.from("schedule_overrides").select("override_date,is_day_off,custom_start,custom_end")
          .eq("specialist_id", sid).gte("override_date", kyivNow().date).order("override_date"),
        sb.from("schedule_override_intervals").select("id,override_date,start_time,end_time")
          .eq("specialist_id", sid).gte("override_date", kyivNow().date).order("override_date").order("start_time"),
      ]);
      for (const result of [w, o, ob]) if (result.error) throw dbError(result.error);
      return { specialist_id: sid, weekly: w.data ?? [], overrides: (o.data ?? []).map((x: Any) => ({
        ...x, intervals: (ob.data ?? []).filter((b: Any) => b.override_date === x.override_date)
      })) };
    }

    case "POST /staff/schedule": {
      need(user, [...STAFF, "partner"]);
      const sid = await targetSpecialistId(user, body.specialist_id);
      if (!Array.isArray(body.weekly) || body.weekly.length > 7) throw bad("Некоректний графік");
      const rows: Any[] = [];
      for (const d of body.weekly) {
        const day = intIn(d.day_of_week, 0, 6, "день тижня");
        const intervals = Array.isArray(d.intervals) ? d.intervals : (d.is_working === false ? [] : [{start_time:d.start_time,end_time:d.end_time}]);
        if (intervals.length > 5) throw bad("Не більше п’яти робочих інтервалів на день");
        const sorted = intervals.map((x: Any) => ({start_time:timeStr(x.start_time,"початок"),end_time:timeStr(x.end_time,"кінець")}))
          .sort((a: Any,b: Any)=>a.start_time.localeCompare(b.start_time));
        for (let i=0;i<sorted.length;i++) {
          if (sorted[i].end_time <= sorted[i].start_time) throw bad("Кінець інтервалу має бути пізніше початку");
          if (i && sorted[i].start_time < sorted[i-1].end_time) throw bad("Робочі інтервали не повинні перетинатися");
          rows.push({specialist_id:sid,day_of_week:day,start_time:sorted[i].start_time,end_time:sorted[i].end_time,is_active:true});
        }
      }
      // Existing bookings are never cancelled when the weekly schedule changes.
      // Count future pending/confirmed appointments that no longer fit the new weekly intervals.
      const today = kyivNow().date;
      const { data: upcoming, error: upcomingError } = await sb.from("appointments")
        .select("id,appointment_date,start_time,end_time")
        .eq("specialist_id", sid)
        .gte("appointment_date", today)
        .in("status", ["pending", "confirmed"])
        .limit(5000);
      if (upcomingError) throw dbError(upcomingError);
      const affected = countAppointmentsOutsideWeeklySchedule(upcoming ?? [], rows);
      const { error: delError } = await sb.from("work_schedule_intervals").delete().eq("specialist_id",sid);
      if (delError) throw dbError(delError);
      if (rows.length) { const { error } = await sb.from("work_schedule_intervals").insert(rows); if (error) throw dbError(error); }
      await audit(user.telegram_id, "schedule_updated", sid, { intervals: rows.length, affected_active_appointments: affected.length });
      return { ok: true, affected_active_appointments: affected.length };
    }

    case "POST /staff/override": {
      need(user, [...STAFF, "partner"]);
      const sid = await targetSpecialistId(user, body.specialist_id);
      if (!isDate(body.date)) throw bad("Некоректна дата");
      const dayOff = body.is_day_off !== false;
      const intervals = Array.isArray(body.intervals) ? body.intervals : [];
      const normalizedIntervals = !dayOff
        ? intervals.map((x: Any) => ({
            start_time: timeStr(x.start_time, "початок"),
            end_time: timeStr(x.end_time, "кінець"),
          }))
        : [];
      normalizedIntervals.sort((a: Any, b: Any) => a.start_time.localeCompare(b.start_time));
      for (let i = 0; i < normalizedIntervals.length; i++) {
        if (
          normalizedIntervals[i].end_time <= normalizedIntervals[i].start_time ||
          (i > 0 && normalizedIntervals[i].start_time < normalizedIntervals[i - 1].end_time)
        ) throw bad("Перевірте інтервали часу");
      }

      let customStart: string | null = null;
      let customEnd: string | null = null;
      if (!dayOff && normalizedIntervals.length === 1) {
        customStart = normalizedIntervals[0].start_time;
        customEnd = normalizedIntervals[0].end_time;
      } else if (!dayOff && normalizedIntervals.length === 0) {
        customStart = timeStr(body.custom_start, "початок");
        customEnd = timeStr(body.custom_end, "кінець");
      }
      if (customStart && customEnd && customEnd <= customStart) {
        throw bad("Кінець має бути пізніше за початок");
      }

      // The database function applies the override and replaces all intervals atomically.
      const { error } = await sb.rpc("set_schedule_override", {
        p_specialist_id: sid,
        p_override_date: body.date,
        p_is_day_off: dayOff,
        p_custom_start: customStart,
        p_custom_end: customEnd,
        p_intervals: normalizedIntervals,
      });
      if (error) throw dbError(error);
      const { count, error: appointmentCountError } = await sb.from("appointments").select("id", { count: "exact", head: true })
        .eq("specialist_id", sid).eq("appointment_date", body.date).in("status", ["pending", "confirmed"]);
      if (appointmentCountError) throw dbError(appointmentCountError);
      await audit(user.telegram_id, "schedule_override_set", sid, { date: body.date, dayOff, intervals: intervals.length });
      return { ok: true, existing_active_appointments: count ?? 0 };
    }

    case "POST /staff/override/delete": {
      need(user, [...STAFF, "partner"]);
      const sid = await targetSpecialistId(user, body.specialist_id);
      if (!isDate(body.date)) throw bad("Некоректна дата");
      const { error: overrideDeleteError } = await sb.from("schedule_overrides").delete().eq("specialist_id", sid).eq("override_date", body.date);
      if (overrideDeleteError) throw dbError(overrideDeleteError);
      const { error: intervalDeleteError } = await sb.from("schedule_override_intervals").delete().eq("specialist_id", sid).eq("override_date", body.date);
      if (intervalDeleteError) throw dbError(intervalDeleteError);
      await audit(user.telegram_id, "schedule_override_deleted", sid, { date: body.date });
      return { ok: true };
    }

    case "GET /staff/profile": {
      need(user, ["specialist", "partner"]);
      const sp = await mySpecialist(user);
      if (!sp) throw new HttpError(404, "Профіль спеціаліста не знайдено");
      const media = Array.isArray(sp.credentials_media) ? sp.credentials_media : [];
      return { profile: { id: sp.id, display_name: sp.display_name, bio: sp.bio ?? "", experience_years: sp.experience_years, photo_url: sp.photo_url, credentials: sp.credentials ?? [], location_settings: sp.location_settings ?? {}, credentials_media: media.map((x: Any) => ({ ...x, url: sb.storage.from("specialist-assets").getPublicUrl(x.path).data.publicUrl })) } };
    }

    case "POST /staff/profile/upload/sign": {
      need(user, ["specialist", "partner"]);
      const sp = await mySpecialist(user);
      if (!sp) throw new HttpError(404, "Профіль спеціаліста не знайдено");
      const kind = body.kind === "photo" ? "photo" : body.kind === "certificate" ? "certificate" : null;
      if (!kind) throw bad("Невідомий тип файлу");
      const mime = str(body.mime_type, 80, "Формат файлу", true)!;
      const allowed = kind === "photo" ? ["image/jpeg", "image/png", "image/webp"] : ["image/jpeg", "image/png", "image/webp", "application/pdf"];
      if (!allowed.includes(mime)) throw bad("Непідтримуваний формат файлу");
      const size = intIn(body.size, 1, 50 * 1024 * 1024, "Розмір файлу");
      const ext = mime === "image/jpeg" ? "jpg" : mime === "image/png" ? "png" : mime === "image/webp" ? "webp" : "pdf";
      const path = sp.id + "/" + kind + "/" + crypto.randomUUID() + "." + ext;
      const { data, error } = await sb.storage.from("specialist-assets").createSignedUploadUrl(path, { upsert: false });
      if (error) throw dbError(error);
      return { path, token: data.token, size, mime_type: mime, file_name: str(body.file_name, 120, "Назва файлу") || (kind === "photo" ? "profile" : "certificate"), kind };
    }

    case "POST /staff/profile/upload/complete": {
      need(user, ["specialist", "partner"]);
      const sp = await mySpecialist(user);
      if (!sp) throw new HttpError(404, "Профіль спеціаліста не знайдено");
      const path = str(body.path, 500, "Шлях файлу", true)!;
      const kind = body.kind === "photo" ? "photo" : body.kind === "certificate" ? "certificate" : null;
      if (!kind || !path.startsWith(sp.id + "/" + kind + "/")) throw new HttpError(403, "Недійсний шлях файлу");
      const mime = str(body.mime_type, 80, "Формат файлу", true)!;
      const allowed = kind === "photo" ? ["image/jpeg", "image/png", "image/webp"] : ["image/jpeg", "image/png", "image/webp", "application/pdf"];
      if (!allowed.includes(mime)) throw bad("Непідтримуваний формат файлу");
      const { data: files, error: listError } = await sb.storage.from("specialist-assets").list(sp.id + "/" + kind, { search: path.split("/").pop() });
      if (listError) throw dbError(listError);
      if (!(files ?? []).some((f: Any) => f.name === path.split("/").pop())) throw bad("Файл ще не завантажено");
      const url = sb.storage.from("specialist-assets").getPublicUrl(path).data.publicUrl;
      if (kind === "photo") {
        const { error } = await sb.from("specialists").update({ photo_url: url }).eq("id", sp.id);
        if (error) throw dbError(error);
      } else {
        const current = Array.isArray(sp.credentials_media) ? sp.credentials_media : [];
        const item = { path, name: str(body.file_name, 120, "Назва файлу") || "Сертифікат", mime_type: mime };
        const { error } = await sb.from("specialists").update({ credentials_media: [...current, item].slice(-30) }).eq("id", sp.id);
        if (error) throw dbError(error);
      }
      await audit(user.telegram_id, "specialist_profile_file_uploaded", sp.id, { kind, mime_type: mime });
      return { ok: true, url };
    }
    case "POST /staff/profile/upload": {
      need(user, ["specialist", "partner"]);
      const sp = await mySpecialist(user);
      if (!sp) throw new HttpError(404, "Профіль спеціаліста не знайдено");
      const kind = body.kind === "photo" ? "photo" : body.kind === "certificate" ? "certificate" : null;
      if (!kind) throw bad("Невідомий тип файлу");
      const mime = str(body.mime_type, 80, "Формат файлу", true);
      const allowed = kind === "photo" ? ["image/jpeg", "image/png", "image/webp"] : ["image/jpeg", "image/png", "image/webp", "application/pdf"];
      if (!allowed.includes(mime)) throw bad("Підтримуються JPG, PNG, WEBP та PDF для сертифікатів");
      const encoded = str(body.file_base64, 69905067, "Файл", true);
      const raw = encoded.includes(",") ? encoded.slice(encoded.indexOf(",") + 1) : encoded;
      if (raw.length > 69905067) throw bad("Файл завеликий. Максимум 50 МБ");
      let binary: string;
      try { binary = atob(raw); } catch { throw bad("Не вдалося прочитати файл"); }
      if (binary.length > 50 * 1024 * 1024) throw bad("Файл завеликий. Максимум 50 МБ");
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
      const ext = mime === "image/jpeg" ? "jpg" : mime === "image/png" ? "png" : mime === "image/webp" ? "webp" : "pdf";
      const original = str(body.file_name ?? (kind === "photo" ? "profile" : "certificate"), 120, "Назва файлу");
      const path = sp.id + "/" + kind + "/" + crypto.randomUUID() + "." + ext;
      const { error: uploadError } = await sb.storage.from("specialist-assets").upload(path, bytes, { contentType: mime, upsert: false, cacheControl: "3600" });
      if (uploadError) throw dbError(uploadError);
      const url = sb.storage.from("specialist-assets").getPublicUrl(path).data.publicUrl;
      if (kind === "photo") {
        const { error } = await sb.from("specialists").update({ photo_url: url }).eq("id", sp.id);
        if (error) throw dbError(error);
      } else {
        const current = Array.isArray(sp.credentials_media) ? sp.credentials_media : [];
        const item = { path, name: original || "Сертифікат", mime_type: mime };
        const { error } = await sb.from("specialists").update({ credentials_media: [...current, item].slice(-20) }).eq("id", sp.id);
        if (error) throw dbError(error);
      }
      await audit(user.telegram_id, kind === "photo" ? "specialist_photo_uploaded" : "specialist_document_uploaded", sp.id, { mime_type: mime });
      return { ok: true, kind, url, name: original };
    }

    case "POST /staff/profile/media-delete": {
      need(user, ["specialist", "partner"]);
      const sp = await mySpecialist(user);
      if (!sp) throw new HttpError(404, "Профіль спеціаліста не знайдено");
      const path = str(body.path, 500, "Файл", true);
      if (!path.startsWith(sp.id + "/certificate/")) throw new HttpError(403, "Не можна видалити цей файл");
      const current = Array.isArray(sp.credentials_media) ? sp.credentials_media : [];
      const target = current.find((x: Any) => x.path === path);
      if (!target) throw new HttpError(404, "Файл не знайдено");
      const { error: storageError } = await sb.storage.from("specialist-assets").remove([path]);
      if (storageError) throw dbError(storageError);
      const { error } = await sb.from("specialists").update({ credentials_media: current.filter((x: Any) => x.path !== path) }).eq("id", sp.id);
      if (error) throw dbError(error);
      await audit(user.telegram_id, "specialist_document_deleted", sp.id, {});
      return { ok: true };
    }

    case "POST /staff/profile": {
      need(user, ["specialist", "partner"]);
      const sp = await mySpecialist(user);
      if (!sp) throw new HttpError(404, "Профіль спеціаліста не знайдено");
      const patch: Any = {};
      if (body.display_name !== undefined) patch.display_name = str(body.display_name, 100, "Імʼя", true);
      if (body.bio !== undefined) patch.bio = str(body.bio, 1000, "Опис");
      if (body.photo_url !== undefined) patch.photo_url = str(body.photo_url, 500, "Фото");
      if (body.credentials !== undefined) patch.credentials = Array.isArray(body.credentials) ? body.credentials.map((x: unknown) => str(x, 300, "Документ", true)).filter(Boolean).slice(0, 20) : [];
      if (body.experience_years !== undefined) patch.experience_years = body.experience_years === "" || body.experience_years === null ? null : intIn(body.experience_years, 0, 80, "Досвід");
      if (body.share_earnings !== undefined) patch.share_earnings = body.share_earnings === true;
      if (body.location_settings !== undefined) {
        const cfg=body.location_settings;
        if(!cfg||typeof cfg!=="object"||Array.isArray(cfg))throw bad("Некоректні налаштування місця роботи");
        const base=cfg.base&&typeof cfg.base==="object"?cfg.base:{};
        const cleanText=(v:unknown,max:number)=>String(v??"").trim().slice(0,max);
        const region=cleanText(base.region,80),district=cleanText(base.district,100),settlement=cleanText(base.settlement,100);
        if((region||district||settlement)&&(!region||!settlement))throw bad("Вкажіть область і населений пункт");
        const studio=base.studio!==false,visit=base.visit===true;
        if(settlement&&!studio&&!visit)throw bad("Оберіть кабінет або виїзд для основного місця");
        const travel=cfg.travel&&typeof cfg.travel==="object"?cfg.travel:{},radius=Number(travel.radius_km||0),fee=Number(travel.fee_amount||0);
        if(![0,10,20,30,50,75,100].includes(radius)||!Number.isFinite(fee)||fee<0||fee>100000)throw bad("Перевірте радіус і доплату за виїзд");
        const feeMode=["none","fixed","distance"].includes(travel.fee_mode)?travel.fee_mode:"none";
        const additional=Array.isArray(cfg.additional)?cfg.additional.slice(0,100).map((x:Any)=>{const mode=["studio","visit","both"].includes(x?.mode)?x.mode:"visit";const item={settlement:cleanText(x?.settlement,100),district:cleanText(x?.district,100),region:cleanText(x?.region,80),mode};if(!item.settlement||!item.region)throw bad("Для додаткового населеного пункту вкажіть назву й область");return item;}):[];
        const exclude=Array.isArray(travel.exclude)?travel.exclude.slice(0,100).map((x:unknown)=>cleanText(x,100)).filter(Boolean):[];
        if(travel.enabled===true&&!visit&&additional.length===0)throw bad("Для виїзду вкажіть основний або додатковий населений пункт");
        patch.location_settings={base:{region,district,settlement,studio,visit},travel:{enabled:travel.enabled===true,radius_km:radius,fee_mode:feeMode,fee_amount:fee,exclude},additional};
      }
      const { error } = await sb.from("specialists").update(patch).eq("id", sp.id);
      if (error) throw dbError(error);
      await audit(user.telegram_id, "profile_updated", sp.id, {});
      return { ok: true };
    }

    case "GET /staff/stats": {
      need(user, [...STAFF, "partner"]);
      const sp = ["specialist", "partner"].includes(user.role) ? await mySpecialist(user) : null;
      if (user.role === "specialist" && !sp) throw new HttpError(404, "Профіль спеціаліста не знайдено");
      if (user.role === "partner" && !sp) return { by_status: {}, overdue_pending: 0, total: 0, earnings: 0, share_earnings: false, colleagues: [] };
      let qb = sb.from("appointments").select("status,created_at,appointment_date,specialist_id,service_price_snapshot").limit(5000);
      if (user.role === "partner" || user.role === "specialist") {
        // This screen is personal; never mix a manager's team earnings into their own statistics.
        qb = qb.eq("specialist_id", sp.id);
      }
      const { data, error } = await qb;
      if (error) throw dbError(error);
      const today = kyivNow().date;
      const by: Record<string, number> = { pending: 0, confirmed: 0, completed: 0, no_show: 0, rejected: 0, cancelled: 0 };
      let overdue = 0;
      for (const r of data ?? []) {
        by[r.status] = (by[r.status] ?? 0) + 1;
        if (r.status === "pending" && (r.appointment_date < today || Date.now() - Date.parse(r.created_at) > 86400000)) overdue++;
      }
      const earnings = (data ?? []).filter((r: Any) => r.status === "completed").reduce((sum: number, r: Any) => sum + Number(r.service_price_snapshot || 0), 0);
      let share_earnings = false, colleagues: Any[] = [];
      if (sp) {
        const { data: own } = await sb.from("specialists").select("share_earnings").eq("id", sp.id).maybeSingle();
        share_earnings = own?.share_earnings === true;
        const { data: peers } = await sb.from("specialists").select("id,display_name").eq("is_active", true).eq("share_earnings", true).neq("id", sp.id);
        for (const peer of peers ?? []) {
          const total = (data ?? []).length >= 0 ? await sb.from("appointments").select("service_price_snapshot").eq("specialist_id", peer.id).eq("status", "completed").limit(5000) : {data:[]};
          colleagues.push({ specialist_id: peer.id, display_name: peer.display_name, earnings: (total.data ?? []).reduce((sum: number, r: Any) => sum + Number(r.service_price_snapshot || 0), 0) });
        }
      }
      return { by_status: by, overdue_pending: overdue, total: (data ?? []).length, earnings, share_earnings, colleagues };
    }

    case "POST /staff/appointment-status": {
      need(user, [...STAFF, "partner"]);
      const id = uuid(body.id);
      const status = body.status === "completed" ? "completed" : body.status === "no_show" ? "no_show" : null;
      if (!status) throw bad("Некоректний статус");
      const L = await loadAppointment(id);
      if (!L) throw new HttpError(404, "Запис не знайдено");
      if (user.role === "specialist") {
        const sp = await mySpecialist(user);
        if ((!sp || L.a.specialist_id !== sp.id) && !(await canManagePartnerAppointment(user, L.a)))
          throw new HttpError(403, "Це не ваш запис і не спеціаліст вашої партнерської команди");
      } else if (user.role === "partner") {
        if (!(await canManagePartnerAppointment(user, L.a))) throw new HttpError(403, "Цей спеціаліст не належить до вашої команди");
      } else if (user.role !== "admin") {
        throw new HttpError(403, "Недостатньо прав для зміни статусу");
      }
      const allowed = status === "completed"
        ? L.a.status === "confirmed"
        : ["confirmed", "completed"].includes(L.a.status) && (L.a.status !== "completed" || L.a.appointment_date >= addDays(kyivNow().date, -1));
      if (!allowed) throw bad("Цей запис уже не можна змінити");
      const { data, error } = await sb.from("appointments").update({ status }).eq("id", id).eq("status", L.a.status).select("id,status").maybeSingle();
      if (error) throw dbError(error);
      if (!data) throw bad("Статус запису вже змінився");
      await audit(user.telegram_id, status === "completed" ? "appointment_completed" : "appointment_no_show", id, {});
      return { ok: true, status };
    }

    case "POST /reviews": {
      // The authenticated user must own the completed appointment; patient role is not required.
      const appointmentId = uuid(body.appointment_id);
      const rating = intIn(body.rating, 1, 5, "Оцінка");
      const comment = str(body.comment, 1000, "Відгук");
      const { data: appointment, error: appointmentError } = await sb.from("appointments")
        .select("id,patient_user_id,specialist_id,status").eq("id", appointmentId).maybeSingle();
      if (appointmentError) throw dbError(appointmentError);
      if (!appointment || appointment.patient_user_id !== user.id) throw new HttpError(404, "Запис не знайдено");
      if (appointment.status !== "completed") throw bad("Оцінити можна лише завершений запис");
      const { data, error } = await sb.from("specialist_reviews").insert({
        appointment_id: appointment.id, specialist_id: appointment.specialist_id,
        patient_user_id: user.id, rating, comment, is_published: true,
      }).select("id,rating,comment,created_at").single();
      if (error) throw dbError(error);
      await audit(user.telegram_id, "specialist_review_created", data.id, { specialist_id: appointment.specialist_id, rating });
      return { ok: true, review: data };
    }

    case "POST /patient-reviews": {
      need(user, [...STAFF, "partner"]);
      const appointmentId = uuid(body.appointment_id);
      const rating = intIn(body.rating, 1, 5, "Оцінка");
      const comment = str(body.comment, 1000, "Коментар");
      const { data: appointment, error: appointmentError } = await sb.from("appointments").select("id,patient_user_id,specialist_id,status,partner_profile_id").eq("id", appointmentId).maybeSingle();
      if (appointmentError) throw dbError(appointmentError);
      if (!appointment) throw new HttpError(404, "Запис не знайдено");
      if (appointment.status !== "completed") throw bad("Оцінити пацієнта можна лише після завершеної послуги");
      if (user.role === "specialist") {
        const specialist = await mySpecialist(user);
        if ((!specialist || specialist.id !== appointment.specialist_id) && !(await canManagePartnerAppointment(user, appointment)))
          throw new HttpError(403, "Немає доступу до цього запису");
      } else if (user.role === "partner" && !(await canManagePartnerAppointment(user, appointment))) {
        throw new HttpError(403, "Цей запис не належить до спеціалістів вашої партнерської команди");
      }
      const { data, error } = await sb.from("patient_reviews").insert({appointment_id:appointment.id,patient_user_id:appointment.patient_user_id,specialist_id:appointment.specialist_id,rating,comment}).select("id,rating,comment,created_at").single();
      if (error) throw dbError(error);
      await audit(user.telegram_id, "patient_review_created", data.id, { patient_user_id: appointment.patient_user_id, rating });
      return { ok: true, review: data };
    }

    case "GET /reviews": {
      const specialistId = q.get("specialist_id");
      const page = Math.max(1, Number(q.get("page") || 1));
      const pageSize = 5;
      let query = sb.from("specialist_reviews")
        .select("id,rating,comment,created_at,specialist_id", {count:"exact"})
        .eq("is_published", true);
      if (specialistId) query = query.eq("specialist_id", uuid(specialistId));
      const from = (page - 1) * pageSize;
      const { data, error, count } = await query
        .order("created_at", {ascending:false})
        .range(from, from + pageSize - 1);
      if (error) throw dbError(error);
      const rows = data ?? [];
      const specialistIds = [...new Set(rows.map((r: Any) => r.specialist_id))];
      const { data: specialistRows, error: specialistsError } = specialistIds.length
        ? await sb.from("specialists").select("id,display_name").in("id", specialistIds)
        : { data: [], error: null };
      if (specialistsError) throw dbError(specialistsError);
      const specialists = new Map((specialistRows ?? []).map((x: Any) => [x.id, x]));
      const total = count ?? 0;
      return {
        reviews: rows.map((r: Any) => ({
          id:r.id, rating:r.rating, comment:r.comment, created_at:r.created_at,
          author:"Клієнт",
          specialist_name:specialists.get(r.specialist_id)?.display_name || "Спеціаліст",
        })),
        page, page_size:pageSize, total, pages:Math.ceil(total/pageSize),
      };
    }

    case "GET /support/tickets": {
      const { data, error } = await sb.from("support_tickets").select("*").eq("user_id", user.id).order("created_at", {ascending:false}).limit(50);
      if (error) throw dbError(error);
      return { tickets: data ?? [] };
    }
    case "POST /support/tickets": {
      const category = str(body.category, 30, "Категорія", true)!;
      if (!["complaint","bug","booking","payment","account","other"].includes(category)) throw bad("Оберіть коректну категорію");
      const subject = str(body.subject, 120, "Тема", true)!;
      const message = str(body.message, 5000, "Опис", true)!;
      if (subject.length < 3 || message.length < 10) throw bad("Тема має містити від 3 символів, опис — від 10");
      const { data, error } = await sb.from("support_tickets").insert({user_id:user.id,category,subject,message}).select("*").single();
      if (error) throw dbError(error);
      await audit(user.telegram_id, "support_ticket_created", data.id, {category,subject});
      return { ticket:data };
    }
    case "GET /admin/support": {
      need(user, ["admin", "moderator"]);
      const status=q.get("status");
      let query=sb.from("support_tickets").select("*").order("created_at", {ascending:false}).limit(300);
      if(status&&["open","in_progress","resolved","closed"].includes(status))query=query.eq("status",status);
      const {data,error}=await query;
      if(error)throw dbError(error);
      const rows=data??[], ids=[...new Set(rows.map((r:Any)=>r.user_id))];
      const usersResult=ids.length?await sb.from("users").select("id,full_name,username,telegram_id,phone").in("id",ids):{data:[],error:null};
      if(usersResult.error)throw dbError(usersResult.error);
      const users=new Map((usersResult.data??[]).map((u:Any)=>[u.id,u]));
      return {tickets:rows.map((r:Any)=>({...r,author:users.get(r.user_id)?.full_name||users.get(r.user_id)?.username||"Користувач",telegram_id:users.get(r.user_id)?.telegram_id,phone:users.get(r.user_id)?.phone}))};
    }
    case "POST /admin/support/reply": {
      need(user, ["admin", "moderator"]);
      const id=uuid(body.id), status=str(body.status,20,"Статус",true)!;
      if(!["open","in_progress","resolved","closed"].includes(status))throw bad("Некоректний статус звернення");
      const reply=str(body.admin_reply,5000,"Відповідь");
      const {data:previous,error:previousError}=await sb.from("support_tickets").select("user_id,subject,admin_reply").eq("id",id).maybeSingle();
      if(previousError)throw dbError(previousError);
      if(!previous)throw new HttpError(404,"Звернення не знайдено");
      const now=new Date().toISOString();
      const {data,error}=await sb.from("support_tickets").update({status,updated_at:now,admin_reply:reply||null,replied_by:reply?user.id:null,replied_at:reply?now:null}).eq("id",id).select("*").maybeSingle();
      if(error)throw dbError(error);
      if(!data)throw new HttpError(404,"Звернення не знайдено");
      let notificationCreated=false;
      if(reply&&reply!==previous.admin_reply){
        const supportBody="Ми відповіли на ваше звернення «"+previous.subject+"». Перегляньте відповідь у розділі «Допомога».";
        const noticeId=await createInAppNotification({
          recipient_user_id:previous.user_id,notification_type:"support_ticket_reply",
          title:"Відповідь технічної підтримки",body:supportBody,
          data:{ticket_id:id},dedupe_key:"support-ticket-reply:"+id+":"+now,
        });
        await sendTrackedTelegramNotification(noticeId,previous.user_id,"💬 "+supportBody);
        notificationCreated=!!noticeId;
      }
      await audit(user.telegram_id,"support_ticket_updated",id,{status,has_reply:!!reply,notification_created:notificationCreated});
      return {ticket:data,notification_created:notificationCreated};
    }

    // ----- admin -----
    case "GET /admin/analytics": {
      need(user, ["admin"]);
      const from = q.get("from") || addDays(kyivNow().date, -29);
      const to = q.get("to") || kyivNow().date;
      if (!isDate(from) || !isDate(to) || from > to) throw bad("Перевірте діапазон дат");
      const { data, error } = await sb.from("appointments")
        .select("id,appointment_date,status,specialist_id,service_id,service_title_snapshot,service_price_snapshot,specialist:specialists(display_name),service:services(title,price)")
        .gte("appointment_date", from).lte("appointment_date", to)
        .order("appointment_date", {ascending:true}).limit(10000);
      if (error) throw dbError(error);
      const rows = data ?? [];
      const status: Record<string,number> = {pending:0,confirmed:0,completed:0,no_show:0,rejected:0,cancelled:0};
      const byDay = new Map<string,{date:string,appointments:number,revenue:number}>();
      const bySpecialist = new Map<string,{name:string,appointments:number,completed:number,revenue:number}>();
      const byService = new Map<string,{name:string,appointments:number,revenue:number}>();
      let revenue=0;
      for (const r of rows) {
        status[r.status]=(status[r.status]??0)+1;
        const amount=Number(r.service_price_snapshot ?? (r.service as Any)?.price ?? 0);
        const earned=r.status==="completed"?amount:0;
        revenue+=earned;
        const day=byDay.get(r.appointment_date)??{date:r.appointment_date,appointments:0,revenue:0};
        day.appointments++;day.revenue+=earned;byDay.set(r.appointment_date,day);
        const spec=bySpecialist.get(r.specialist_id)??{name:(r.specialist as Any)?.display_name??"Спеціаліст",appointments:0,completed:0,revenue:0};
        spec.appointments++;if(r.status==="completed"){spec.completed++;spec.revenue+=amount;}bySpecialist.set(r.specialist_id,spec);
        const serviceName=r.service_title_snapshot??(r.service as Any)?.title??"Послуга";
        const svc=byService.get(r.service_id)??{name:serviceName,appointments:0,revenue:0};
        svc.appointments++;svc.revenue+=earned;byService.set(r.service_id,svc);
      }
      return {from,to,total:rows.length,revenue,status,
        cancellation_rate:rows.length?Math.round((status.cancelled/rows.length)*1000)/10:0,
        no_show_rate:rows.length?Math.round((status.no_show/rows.length)*1000)/10:0,
        by_day:[...byDay.values()],by_specialist:[...bySpecialist.values()].sort((a,b)=>b.revenue-a.revenue),
        by_service:[...byService.values()].sort((a,b)=>b.appointments-a.appointments)};
    }

    case "GET /admin/overview": {
      need(user, ["admin"]);
      const [sp, sv, ss, us, pm] = await Promise.all([
        sb.from("specialists").select("*").order("display_name"),
        sb.from("services").select("*").order("title"),
        sb.from("specialist_services").select("specialist_id,service_id"),
        sb.from("users").select("id,telegram_id,username,full_name,phone,role,created_at").order("created_at", { ascending: false }).limit(300),
        sb.from("partner_members").select("user_id").eq("status", "active").limit(2000),
      ]);
      const users = us.data ?? [];
      const partnerUserIds = new Set((pm.data ?? []).map((m: Any) => m.user_id));
      const usersWithPartnerAccess = users.map((u: Any) => ({ ...u, has_partner_access: partnerUserIds.has(u.id) }));
      const uMap = new Map(usersWithPartnerAccess.map((u: Any) => [u.id, u]));
      const specialists = (sp.data ?? []).map((s: Any) => ({
        ...s,
        telegram_id: (uMap.get(s.user_id) as Any)?.telegram_id ?? null,
        credentials_media: (Array.isArray(s.credentials_media) ? s.credentials_media : []).map((x: Any) => ({ ...x, url: sb.storage.from("specialist-assets").getPublicUrl(x.path).data.publicUrl })),
        service_ids: (ss.data ?? []).filter((l: Any) => l.specialist_id === s.id).map((l: Any) => l.service_id),
      }));
      return { specialists, services: sv.data ?? [], users: usersWithPartnerAccess };
    }

    case "POST /admin/specialist/media/upload/sign": {
      need(user, ["admin"]);
      const specialistId = uuid(body.specialist_id);
      const { data: specialist, error: specialistError } = await sb.from("specialists").select("id").eq("id", specialistId).maybeSingle();
      if (specialistError) throw dbError(specialistError);
      if (!specialist) throw new HttpError(404, "Спеціаліста не знайдено");
      const mime = str(body.mime_type, 80, "Формат файлу", true)!;
      if (!["image/jpeg", "image/png", "image/webp", "application/pdf"].includes(mime)) throw bad("Підтримуються JPG, PNG, WEBP та PDF");
      intIn(body.size, 1, 50 * 1024 * 1024, "Розмір файлу");
      const ext = mime === "image/jpeg" ? "jpg" : mime === "image/png" ? "png" : mime === "image/webp" ? "webp" : "pdf";
      const path = specialistId + "/certificate/" + crypto.randomUUID() + "." + ext;
      const { data, error } = await sb.storage.from("specialist-assets").createSignedUploadUrl(path, { upsert: false });
      if (error) throw dbError(error);
      return { path, token: data.token, mime_type: mime };
    }

    case "POST /admin/specialist/media/upload/complete": {
      need(user, ["admin"]);
      const specialistId = uuid(body.specialist_id);
      const path = str(body.path, 500, "Шлях файлу", true)!;
      if (!path.startsWith(specialistId + "/certificate/")) throw new HttpError(403, "Недійсний шлях файлу");
      const mime = str(body.mime_type, 80, "Формат файлу", true)!;
      if (!["image/jpeg", "image/png", "image/webp", "application/pdf"].includes(mime)) throw bad("Непідтримуваний формат файлу");
      const { data: files, error: listError } = await sb.storage.from("specialist-assets").list(specialistId + "/certificate", { search: path.split("/").pop() });
      if (listError) throw dbError(listError);
      if (!(files ?? []).some((f: Any) => f.name === path.split("/").pop())) throw bad("Файл ще не завантажено");
      const { data: specialist, error: specialistError } = await sb.from("specialists").select("id,credentials_media").eq("id", specialistId).maybeSingle();
      if (specialistError) throw dbError(specialistError);
      if (!specialist) throw new HttpError(404, "Спеціаліста не знайдено");
      const current = Array.isArray(specialist.credentials_media) ? specialist.credentials_media : [];
      if (current.length >= 30) throw bad("Можна зберігати не більше 30 документів");
      const item = { path, name: str(body.file_name, 120, "Назва файлу") || "Документ", mime_type: mime };
      const { error } = await sb.from("specialists").update({ credentials_media: [...current, item] }).eq("id", specialistId);
      if (error) throw dbError(error);
      await audit(user.telegram_id, "admin_specialist_document_uploaded", specialistId, { mime_type: mime });
      return { ok: true, url: sb.storage.from("specialist-assets").getPublicUrl(path).data.publicUrl };
    }

    case "POST /admin/specialist/media-delete": {
      need(user, ["admin"]);
      const specialistId = uuid(body.specialist_id);
      const path = str(body.path, 500, "Файл", true);
      if (!path.startsWith(specialistId + "/certificate/")) throw new HttpError(403, "Не можна видалити цей файл");
      const { data: specialist, error: specialistError } = await sb.from("specialists").select("credentials_media").eq("id", specialistId).maybeSingle();
      if (specialistError) throw dbError(specialistError);
      if (!specialist) throw new HttpError(404, "Спеціаліста не знайдено");
      const current = Array.isArray(specialist.credentials_media) ? specialist.credentials_media : [];
      if (!current.some((x: Any) => x.path === path)) throw new HttpError(404, "Файл не знайдено");
      const { error: storageError } = await sb.storage.from("specialist-assets").remove([path]);
      if (storageError) throw dbError(storageError);
      const { error } = await sb.from("specialists").update({ credentials_media: current.filter((x: Any) => x.path !== path) }).eq("id", specialistId);
      if (error) throw dbError(error);
      await audit(user.telegram_id, "admin_specialist_document_deleted", specialistId, {});
      return { ok: true };
    }

    case "POST /admin/specialist/photo/upload/sign": {
      need(user, ["admin"]);
      const specialistId = uuid(body.specialist_id);
      const { data: specialist, error: specialistError } = await sb.from("specialists").select("id").eq("id", specialistId).maybeSingle();
      if (specialistError) throw dbError(specialistError);
      if (!specialist) throw new HttpError(404, "Спеціаліста не знайдено");
      const mime = str(body.mime_type, 80, "Формат файлу", true)!;
      if (!["image/jpeg", "image/png", "image/webp"].includes(mime)) throw bad("Підтримуються JPG, PNG або WEBP");
      intIn(body.size, 1, 50 * 1024 * 1024, "Розмір файлу");
      const ext = mime === "image/jpeg" ? "jpg" : mime === "image/png" ? "png" : "webp";
      const path = specialistId + "/photo/" + crypto.randomUUID() + "." + ext;
      const { data, error } = await sb.storage.from("specialist-assets").createSignedUploadUrl(path, { upsert: false });
      if (error) throw dbError(error);
      return { path, token: data.token, mime_type: mime, file_name: str(body.file_name, 120, "Назва файлу") || "profile" };
    }

    case "POST /admin/specialist/photo/upload/complete": {
      need(user, ["admin"]);
      const specialistId = uuid(body.specialist_id);
      const path = str(body.path, 500, "Шлях файлу", true)!;
      if (!path.startsWith(specialistId + "/photo/")) throw new HttpError(403, "Недійсний шлях файлу");
      const mime = str(body.mime_type, 80, "Формат файлу", true)!;
      if (!["image/jpeg", "image/png", "image/webp"].includes(mime)) throw bad("Підтримуються JPG, PNG або WEBP");
      const { data: files, error: listError } = await sb.storage.from("specialist-assets").list(specialistId + "/photo", { search: path.split("/").pop() });
      if (listError) throw dbError(listError);
      if (!(files ?? []).some((f: Any) => f.name === path.split("/").pop())) throw bad("Файл ще не завантажено");
      const { data: specialist, error: specialistError } = await sb.from("specialists").select("id,photo_url").eq("id", specialistId).maybeSingle();
      if (specialistError) throw dbError(specialistError);
      if (!specialist) throw new HttpError(404, "Спеціаліста не знайдено");
      const url = sb.storage.from("specialist-assets").getPublicUrl(path).data.publicUrl;
      const { error } = await sb.from("specialists").update({ photo_url: url }).eq("id", specialistId);
      if (error) throw dbError(error);
      const previousPrefix = "/storage/v1/object/public/specialist-assets/";
      const oldUrl = String(specialist.photo_url || "");
      const oldPath = oldUrl.includes(previousPrefix) ? decodeURIComponent(oldUrl.split(previousPrefix)[1].split("?")[0]) : "";
      if (oldPath.startsWith(specialistId + "/photo/") && oldPath !== path) {
        const { error: removeError } = await sb.storage.from("specialist-assets").remove([oldPath]);
        if (removeError) console.error("old specialist photo cleanup failed", removeError);
      }
      await audit(user.telegram_id, "admin_specialist_photo_uploaded", specialistId, { mime_type: mime });
      return { ok: true, url };
    }

    case "POST /admin/specialist": {
      need(user, ["admin"]);
      const displayName = str(body.display_name, 100, "Імʼя", true)!;
      const patch: Any = {
        display_name: displayName,
        bio: str(body.bio, 1000, "Опис"),
        experience_years: body.experience_years === undefined || body.experience_years === null || body.experience_years === "" ? null : intIn(body.experience_years, 0, 80, "Досвід"),
        photo_url: str(body.photo_url, 500, "Фото"),
        credentials: Array.isArray(body.credentials) ? body.credentials.map((x: unknown) => str(x, 300, "Документ", true)).filter(Boolean).slice(0, 20) : [],
        is_active: body.is_active !== false,
        slot_step_minutes: body.slot_step_minutes ? intIn(body.slot_step_minutes, 5, 240, "Крок слотів") : 30,
      };
      if (body.location_settings !== undefined) {
        const cfg=body.location_settings;
        if(!cfg||typeof cfg!=="object"||Array.isArray(cfg))throw bad("Некоректні налаштування місця роботи");
        const base=cfg.base&&typeof cfg.base==="object"?cfg.base:{};
        const cleanText=(v:unknown,max:number)=>String(v??"").trim().slice(0,max);
        const region=cleanText(base.region,80),district=cleanText(base.district,100),settlement=cleanText(base.settlement,100);
        if((region||district||settlement)&&(!region||!settlement))throw bad("Вкажіть область і населений пункт");
        const studio=base.studio!==false,visit=base.visit===true;
        if(settlement&&!studio&&!visit)throw bad("Оберіть кабінет або виїзд для основного місця");
        const travel=cfg.travel&&typeof cfg.travel==="object"?cfg.travel:{},radius=Number(travel.radius_km||0),fee=Number(travel.fee_amount||0);
        if(![0,10,20,30,50,75,100].includes(radius)||!Number.isFinite(fee)||fee<0||fee>100000)throw bad("Перевірте радіус і доплату за виїзд");
        const feeMode=["none","fixed","distance"].includes(travel.fee_mode)?travel.fee_mode:"none";
        const additional=Array.isArray(cfg.additional)?cfg.additional.slice(0,100).map((x:Any)=>{const mode=["studio","visit","both"].includes(x?.mode)?x.mode:"visit";const item={settlement:cleanText(x?.settlement,100),district:cleanText(x?.district,100),region:cleanText(x?.region,80),mode};if(!item.settlement||!item.region)throw bad("Для додаткового населеного пункту вкажіть назву й область");return item;}):[];
        const exclude=Array.isArray(travel.exclude)?travel.exclude.slice(0,100).map((x:unknown)=>cleanText(x,100)).filter(Boolean):[];
        if(travel.enabled===true&&!visit&&additional.length===0)throw bad("Для виїзду вкажіть основний або додатковий населений пункт");
        patch.location_settings={base:{region,district,settlement,studio,visit},travel:{enabled:travel.enabled===true,radius_km:radius,fee_mode:feeMode,fee_amount:fee,exclude},additional};
      }
      let linkUserId: string | undefined;
      if (body.telegram_id) {
        const tgid = Number(body.telegram_id);
        if (!Number.isSafeInteger(tgid) || tgid <= 0) throw bad("Некоректний Telegram ID");
        const { data: u } = await sb.from("users").select("*").eq("telegram_id", tgid).maybeSingle();
        if (!u) {
          const ins = await sb.from("users").insert({ telegram_id: tgid, full_name: displayName, role: "specialist" }).select().single();
          if (ins.error) throw dbError(ins.error);
          linkUserId = ins.data.id;
        } else {
          if (u.role === "patient") await sb.from("users").update({ role: "specialist" }).eq("id", u.id);
          linkUserId = u.id;
        }
      }
      let specId: string;
      if (body.id) {
        specId = uuid(body.id);
        const { error } = await sb.from("specialists").update({ ...patch, ...(linkUserId ? { user_id: linkUserId } : {}) }).eq("id", specId);
        if (error) throw dbError(error);
      } else {
        if (!linkUserId) throw bad("Вкажіть Telegram ID спеціаліста");
        const { data, error } = await sb.from("specialists").insert({ ...patch, user_id: linkUserId }).select("id").single();
        if (error) throw dbError(error);
        specId = data.id;
      }
      if (Array.isArray(body.service_ids)) {
        const ids: string[] = body.service_ids.map((x: unknown) => uuid(x));
        await sb.from("specialist_services").delete().eq("specialist_id", specId);
        if (ids.length) {
          const { error } = await sb.from("specialist_services").insert(ids.map((sid) => ({ specialist_id: specId, service_id: sid })));
          if (error) throw dbError(error);
        }
      }
      await audit(user.telegram_id, body.id ? "specialist_updated" : "specialist_created", specId, { name: displayName });
      return { ok: true, id: specId };
    }

    case "POST /admin/specialist/archive": {
      need(user, ["admin"]);
      const specialistId=uuid(body.id),archived=body.archived===true;
      const {data:specialist,error:findError}=await sb.from("specialists").select("id,display_name,is_archived").eq("id",specialistId).maybeSingle();
      if(findError)throw dbError(findError);
      if(!specialist)throw new HttpError(404,"Спеціаліста не знайдено");
      const {error:updateError}=await sb.from("specialists").update({is_archived:archived,is_active:archived?false:undefined}).eq("id",specialistId);
      if(updateError)throw dbError(updateError);
      await audit(user.telegram_id,archived?"specialist_archived":"specialist_restored",specialistId,{name:specialist.display_name});
      return {ok:true,is_archived:archived};
    }

    case "POST /admin/specialist/delete": {
      need(user, ["admin"]);
      const specialistId = uuid(body.id);
      const { data: purged, error: purgeError } = await sb.rpc("admin_purge_specialist", { p_specialist_id: specialistId });
      if (purgeError) {
        if (purgeError.code === "P0002") throw new HttpError(404, "Спеціаліста не знайдено");
        throw dbError(purgeError);
      }

      const storagePaths = new Set<string>();
      const storagePrefix = "/storage/v1/object/public/specialist-assets/";
      const photoUrl = String(purged?.photo_url || "");
      if (photoUrl.includes(storagePrefix)) {
        try {
          const path = decodeURIComponent(photoUrl.split(storagePrefix)[1].split("?")[0]);
          if (path.startsWith(specialistId + "/")) storagePaths.add(path);
        } catch { /* Ignore malformed legacy URLs; database profile is already purged. */ }
      }
      const documents = Array.isArray(purged?.credentials_media) ? purged.credentials_media : [];
      for (const item of documents) {
        const path = String(item?.path || "");
        if (path.startsWith(specialistId + "/")) storagePaths.add(path);
      }

      let storageCleanupPending = false;
      if (storagePaths.size) {
        const { error: storageError } = await sb.storage.from("specialist-assets").remove([...storagePaths]);
        if (storageError) {
          storageCleanupPending = true;
          console.error("permanent specialist purge storage cleanup failed", { specialistId, error: storageError });
        }
      }

      await audit(user.telegram_id, "specialist_permanently_purged", specialistId, {
        name: purged.display_name,
        deleted_appointments: purged.deleted_appointments,
        deleted_reviews: purged.deleted_reviews,
        deleted_media_files: storagePaths.size,
        storage_cleanup_pending: storageCleanupPending
      });
      return {
        ok: true,
        deleted: true,
        deleted_appointments: purged.deleted_appointments,
        deleted_reviews: purged.deleted_reviews,
        deleted_media_files: storagePaths.size,
        storage_cleanup_pending: storageCleanupPending
      };
    }

    case "POST /admin/service": {
      need(user, ["admin"]);
      const price = Number(body.price);
      if (!Number.isFinite(price) || price < 0 || price > 1000000) throw bad("Некоректна ціна");
      const row: Any = {
        title: str(body.title, 120, "Назва", true),
        description: str(body.description, 1000, "Опис"),
        duration_minutes: intIn(body.duration_minutes, 5, 480, "Тривалість"),
        price,
        is_active: body.is_active !== false,
      };
      let id: string;
      if (body.id) {
        id = uuid(body.id);
        const { error } = await sb.from("services").update(row).eq("id", id);
        if (error) throw dbError(error);
      } else {
        const { data, error } = await sb.from("services").insert(row).select("id").single();
        if (error) throw dbError(error);
        id = data.id;
      }
      await audit(user.telegram_id, body.id ? "service_updated" : "service_created", id, { title: row.title });
      return { ok: true, id };
    }

    case "POST /admin/service/delete": {
      need(user, ["admin"]);
      const serviceId = uuid(body.service_id);
      const { data, error } = await sb.rpc("admin_remove_service", { p_service_id: serviceId });
      if (error) {
        if (error.code === "P0002") throw new HttpError(404, "Послугу не знайдено");
        throw dbError(error);
      }
      await audit(user.telegram_id, "service_removed", serviceId, data ?? {});
      return { ok: true, ...(data ?? {}) };
    }

    case "POST /admin/role": {
      need(user, ["admin"]);
      const tgid = Number(body.telegram_id);
      if (!Number.isSafeInteger(tgid) || tgid <= 0) throw bad("Некоректний Telegram ID");
      if (!["patient", "specialist", "moderator", "admin", "partner"].includes(body.role)) throw bad("Некоректна роль");
      if (ADMIN_ID && tgid === ADMIN_ID && body.role !== "admin") throw bad("Не можна змінити роль головного адміністратора");
      if (body.role === "partner") {
        const { data: partnerUser, error: partnerUserError } = await sb.from("users").select("id,role").eq("telegram_id", tgid).maybeSingle();
        if (partnerUserError) throw dbError(partnerUserError);
        const { count, error: membershipError } = await sb.from("partner_members").select("id", { count: "exact", head: true }).eq("user_id", partnerUser?.id ?? "00000000-0000-0000-0000-000000000000").eq("status", "active");
        if (membershipError) throw dbError(membershipError);
        if (!count) throw new HttpError(409, "Роль «Партнер» можна призначити лише користувачу з активним партнерським профілем.");
        if (partnerUser && !["patient", "partner"].includes(partnerUser.role)) throw new HttpError(409, "Не змінюйте основну роль спеціаліста, модератора або адміністратора на роль партнера. Партнерський кабінет доступний їм через членство.");
      }
      const { data: u } = await sb.from("users").select("id,role").eq("telegram_id", tgid).maybeSingle();
      if (!u) {
        const { error } = await sb.from("users").insert({ telegram_id: tgid, role: body.role });
        if (error) throw dbError(error);
      } else {
        const { error } = await sb.from("users").update({ role: body.role }).eq("id", u.id);
        if (error) throw dbError(error);
      }
      await audit(user.telegram_id, "role_changed", String(tgid), { role: body.role, previous: u?.role ?? null });
      return { ok: true };
    }

    case "GET /admin/specialist-services": {
      need(user, ["admin"]);
      const specialistId = uuid(q.get("specialist_id"));
      const { data, error } = await sb.from("specialist_services")
        .select("specialist_id,service_id,is_active,custom_price,custom_duration_minutes,custom_title,custom_description,equipment_fee,equipment_fee_title")
        .eq("specialist_id", specialistId).order("service_id");
      if (error) throw dbError(error);
      return { services: data ?? [] };
    }

    case "POST /admin/specialist-service/update": {
      need(user, ["admin"]);
      const specialistId = uuid(body.specialist_id), serviceId = uuid(body.service_id);
      const active = body.is_active !== false;
      const price = body.price === "" || body.price === null || body.price === undefined ? null : Number(body.price);
      const duration = body.duration_minutes === "" || body.duration_minutes === null || body.duration_minutes === undefined ? null : intIn(body.duration_minutes, 5, 480, "Тривалість");
      if (price !== null && (!Number.isFinite(price) || price < 0 || price > 1000000)) throw bad("Некоректна ціна");
      const { data: existing, error: findError } = await sb.from("specialist_services")
        .select("service_id").eq("specialist_id", specialistId).eq("service_id", serviceId).maybeSingle();
      if (findError) throw dbError(findError);
      const title = body.title === undefined ? undefined : str(body.title,120,"Назва",true);
      const description = body.description === undefined ? undefined : str(body.description,1000,"Опис");
      const equipmentFee = body.equipment_fee === undefined || body.equipment_fee === "" ? undefined : Number(body.equipment_fee);
      if (equipmentFee !== undefined && (!Number.isFinite(equipmentFee) || equipmentFee < 0 || equipmentFee > 1000000)) throw bad("Некоректна доплата за інвентар");
      const equipmentTitle = body.equipment_fee_title === undefined ? undefined : str(body.equipment_fee_title,120,"Назва інвентарю");
      const row: Any = { specialist_id: specialistId, service_id: serviceId, is_active: active, custom_price: price, custom_duration_minutes: duration };
      if(title!==undefined) row.custom_title=title;
      if(description!==undefined) row.custom_description=description;
      if(equipmentFee!==undefined) row.equipment_fee=equipmentFee;
      if(equipmentTitle!==undefined) row.equipment_fee_title=equipmentTitle;
      const result = existing
        ? await sb.from("specialist_services").update({ is_active: active, custom_price: price, custom_duration_minutes: duration,
            ...(title!==undefined?{custom_title:title}:{}), ...(description!==undefined?{custom_description:description}:{}),
            ...(equipmentFee!==undefined?{equipment_fee:equipmentFee}:{}), ...(equipmentTitle!==undefined?{equipment_fee_title:equipmentTitle}:{}) }).eq("specialist_id", specialistId).eq("service_id", serviceId)
        : await sb.from("specialist_services").insert(row);
      if (result.error) throw dbError(result.error);
      await audit(user.telegram_id, existing ? "admin_specialist_service_updated" : "admin_specialist_service_assigned", serviceId, { specialist_id: specialistId, is_active: active, price, duration });
      return { ok: true };
    }

    case "POST /admin/specialist-service/delete": {
      need(user, ["admin"]);
      const specialistId = uuid(body.specialist_id), serviceId = uuid(body.service_id);
      const { data, error } = await sb.from("specialist_services").delete()
        .eq("specialist_id", specialistId).eq("service_id", serviceId).select("service_id").maybeSingle();
      if (error) throw dbError(error);
      if (!data) throw new HttpError(404, "Послугу цього спеціаліста не знайдено");
      await audit(user.telegram_id, "admin_specialist_service_removed", serviceId, { specialist_id: specialistId });
      return { ok: true };
    }

    case "GET /admin/reviews": {
      need(user, ["admin"]);
      const { data, error } = await sb.from("specialist_reviews")
        .select("id,appointment_id,specialist_id,patient_user_id,rating,comment,is_published,created_at,specialists(display_name)")
        .order("created_at", {ascending:false}).limit(200);
      if (error) throw dbError(error);
      return { reviews: data ?? [] };
    }

    case "POST /admin/review/delete": {
      need(user, ["admin"]);
      const id=uuid(body.id);
      const {data:review,error:findError}=await sb.from("specialist_reviews").select("id,specialist_id,rating").eq("id",id).maybeSingle();
      if(findError)throw dbError(findError);
      if(!review)throw new HttpError(404,"Відгук не знайдено");
      const {error}=await sb.from("specialist_reviews").delete().eq("id",id);
      if(error)throw dbError(error);
      await audit(user.telegram_id,"review_deleted",id,{specialist_id:review.specialist_id,rating:review.rating});
      return {ok:true,deleted:true};
    }

    case "POST /admin/review/visibility": {
      need(user, ["admin"]);
      const id = uuid(body.id);
      const isPublished = body.is_published === true;
      const { data, error } = await sb.from("specialist_reviews")
        .update({is_published:isPublished,updated_at:new Date().toISOString()})
        .eq("id",id).select("id,is_published").maybeSingle();
      if (error) throw dbError(error);
      if (!data) throw new HttpError(404,"Відгук не знайдено");
      await audit(user.telegram_id,isPublished?"review_published":"review_hidden",id,{});
      return {ok:true,review:data};
    }

    case "GET /admin/audit": {
      need(user, ["admin"]);
      const limit = Math.min(Number(q.get("limit")) || 100, 300);
      const { data, error } = await sb.from("audit_logs").select("*").order("created_at", { ascending: false }).limit(limit);
      if (error) throw dbError(error);
      return { logs: data ?? [] };
    }
  }
  throw new HttpError(404, "Маршрут не знайдено");
}

async function autoCompleteExpiredAppointments() {
  const now = kyivNow();
  const time = String(Math.floor(now.minutes / 60)).padStart(2, "0") + ":" + String(now.minutes % 60).padStart(2, "0");
  const { error: oldError } = await sb.from("appointments").update({ status: "completed" })
    .eq("status", "confirmed").lt("appointment_date", now.date);
  if (oldError) throw dbError(oldError);
  const { error: todayError } = await sb.from("appointments").update({ status: "completed" })
    .eq("status", "confirmed").eq("appointment_date", now.date).lte("end_time", time);
  if (todayError) throw dbError(todayError);
}

async function runScheduledReminders() {
  const now = kyivNow();
  const { data: rows, error } = await sb.from("appointments").select("id,appointment_date,start_time,reminder_24h_sent_at,reminder_2h_sent_at").eq("status", "confirmed").gte("appointment_date", now.date).lte("appointment_date", addDays(now.date, 2)).limit(500);
  if (error) throw dbError(error);
  let sent = 0;
  for (const row of rows ?? []) {
    const mins = minutesUntil(row.appointment_date, row.start_time);
    const field = mins >= 1435 && mins <= 1445 && !row.reminder_24h_sent_at ? "reminder_24h_sent_at" : mins >= 115 && mins <= 125 && !row.reminder_2h_sent_at ? "reminder_2h_sent_at" : null;
    if (!field) continue;
    const L = await loadAppointment(row.id);
    if (!L?.patient?.id) continue;
    const lead = field === "reminder_24h_sent_at" ? "Завтра" : "Нагадуємо: за 2 години";
    const when = `${fmtDate(L.a.appointment_date)} о ${hhmm(L.a.start_time)}`;
    const patientMessage = `⏰ ${lead} у вас запис на масаж ${when}. ${L.service?.title ?? "Послуга"} · ${L.specialist?.display_name ?? "Спеціаліст"}.`;
    const patientNoticeId = await createInAppNotification({
      recipient_user_id: L.patient.id, notification_type: field === "reminder_24h_sent_at" ? "appointment_reminder_24h" : "appointment_reminder_2h",
      title: field === "reminder_24h_sent_at" ? "Нагадування про запис на завтра" : "Нагадування про запис через 2 години",
      body: patientMessage, data: { appointment_id: row.id },
      dedupe_key: "appointment-reminder:" + row.id + ":" + field + ":patient",
    });
    await sendTrackedTelegramNotification(patientNoticeId, L.patient.id, patientMessage);
    if (L.specialistUser?.id) {
      const specialistMessage = `⏰ Нагадування про запис ${when}. ${L.service?.title ?? "Послуга"} · ${L.patient?.full_name ?? "Пацієнт"}.`;
      const specialistNoticeId = await createInAppNotification({
        recipient_user_id: L.specialistUser.id, notification_type: field === "reminder_24h_sent_at" ? "appointment_reminder_24h" : "appointment_reminder_2h",
        title: field === "reminder_24h_sent_at" ? "Нагадування про запис на завтра" : "Нагадування про запис через 2 години",
        body: specialistMessage, data: { appointment_id: row.id },
        dedupe_key: "appointment-reminder:" + row.id + ":" + field + ":specialist",
      });
      await sendTrackedTelegramNotification(specialistNoticeId, L.specialistUser.id, specialistMessage);
    }
    if (!patientNoticeId) continue;
    const { error: updateError } = await sb.from("appointments").update({ [field]: new Date().toISOString() }).eq("id", row.id).is(field, null);
    if (updateError) console.error("reminder timestamp update", row.id, updateError); else sent++;
  }
  return { ok: true, sent };
}

async function authorizeReminderCron(req: Request): Promise<boolean> {
  const candidate = req.headers.get("x-reminder-secret") ?? "";
  if (!candidate) return false;
  const { data, error } = await sb.rpc("verify_reminder_cron_secret", { candidate });
  if (error) { console.error("reminder secret verification failed", error); return false; }
  return data === true;
}
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  try {
    const url = new URL(req.url);
    const path = url.pathname.replace(/^\/(?:functions\/v1\/)?api/, "").replace(/\/+$/, "") || "/";
    if (req.method === "POST" && path === "/referral/click") {
      const code = String(body.code ?? "").trim().toLowerCase();
      const visitor = String(body.visitor_id ?? "");
      if (!/^[a-f0-9]{12,24}$/.test(code) || !/^[0-9a-f-]{36}$/i.test(visitor)) throw new HttpError(400, "Некоректне реферальне посилання");
      const { data: codeRow, error: codeError } = await sb.from("partner_referral_codes")
        .select("id,partner_profile_id,partner_profiles(owner_user_id,status)").eq("code", code).eq("is_active", true).maybeSingle();
      if (codeError) throw dbError(codeError);
      if (!codeRow || codeRow.partner_profiles?.status !== "approved") throw new HttpError(404, "Реферальне посилання не знайдено або неактивне");
      const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(visitor));
      const visitorHash = [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, "0")).join("");
      const { data: click, error } = await sb.from("partner_referral_clicks").upsert({ referral_code_id: codeRow.id, visitor_hash: visitorHash }, { onConflict: "referral_code_id,visitor_hash" }).select("id").single();
      if (error) throw dbError(error);
      return json({ click_id: click.id });
    }
    if (req.method === "POST" && path === "/internal/reminders") {
      if (!(await authorizeReminderCron(req))) throw new HttpError(401, "Не авторизовано");
      return json(await runScheduledReminders());
    }
    const auth = req.headers.get("authorization") ?? "";
    const body = req.method === "POST" ? await req.json().catch(() => ({})) : {};
    // Linking requires proof of BOTH identities in the same request:
    // a verified Telegram initData session and a confirmed Supabase Auth session.
    if (req.method === "POST" && path === "/auth/bootstrap") {
      const authUser = await verifyConfirmedAuthUser(auth.toLowerCase().startsWith("bearer ") ? auth.slice(7).trim() : "");
      await enforceRateLimit({ id: authUser.id, role: "patient" }, "auth-bootstrap", 5, 3600);
      const email = String(authUser.email ?? "").trim().toLowerCase();
      const fullName = str(body.full_name, 100, "Ім’я", true)!;
      const phone = normalizePhone(str(body.phone, 30, "Телефон", true)!);
      if (!phone) throw bad("Вкажіть коректний номер телефону");
      const { data: linked, error: linkedError } = await sb.from("users").select("*").eq("auth_user_id", authUser.id).maybeSingle();
      if (linkedError) throw dbError(linkedError);
      if (linked) return json({ profile: linked, already_created: true });
      const { data: emailOwner, error: emailError } = await sb.from("users").select("id").ilike("email", email).maybeSingle();
      if (emailError) throw dbError(emailError);
      if (emailOwner) throw new HttpError(409, "Профіль із цією поштою вже існує. Якщо ви раніше користувалися Masaj.pt через Telegram, відкрийте застосунок у Telegram та прив’яжіть підтверджену пошту в профілі — не створюйте другий профіль.");
      const { data: phoneRows, error: phoneError } = await sb.from("users").select("id,phone").not("phone", "is", null).not("phone_verified_at", "is", null).limit(5000);
      if (phoneError) throw dbError(phoneError);
      if ((phoneRows ?? []).some((row: Any) => row.id && row.phone && normalizePhone(String(row.phone)) === phone)) {
        throw new HttpError(409, "Профіль із таким телефоном уже існує. Якщо це ваш Telegram-профіль, прив’яжіть до нього пошту в Telegram, щоб не створювати дублікат.");
      }
      const { data: profile, error: createError } = await sb.from("users").insert({
        auth_user_id: authUser.id, email, email_verified_at: authUser.email_confirmed_at,
        full_name: fullName, phone, role: "patient",
      }).select("*").single();
      if (createError || !profile) {
        if (createError?.code === "23505") throw new HttpError(409, "Цей email або телефон уже використовується. Перевірте, чи не маєте ви профілю Masaj.pt.");
        throw dbError(createError);
      }
      await applyReferralConversion(profile, req.headers.get("x-referral-click-id"));
      await enforceApiRateLimits(profile, req.method, path);
      await audit(null, "browser_patient_profile_created", String(profile.id), { email });
      return json({ profile, already_created: false });
    }
    if (req.method === "POST" && path === "/auth/link") {
      const rawTelegram = req.headers.get("x-telegram-init-data") ?? "";
      const initUser = await verifyInitData(rawTelegram);
      const authUser = await verifyConfirmedAuthUser(auth.toLowerCase().startsWith("bearer ") ? auth.slice(7).trim() : "");
      const telegramProfile = await ensureUser(initUser);
      await applyReferralConversion(telegramProfile, req.headers.get("x-referral-click-id"));
      await enforceApiRateLimits(telegramProfile, req.method, path);
      const { profile: linked, email } = await linkTelegramProfile(sb, telegramProfile, authUser, (status, message) => { throw new HttpError(status, message); });
      await audit(telegramProfile.telegram_id ?? null, "browser_account_linked", String(linked.id), { email });
      return json({ ok: true, profile: linked });
    }
    if (req.method === "POST" && path === "/auth/unlink") {
      const rawTelegram = req.headers.get("x-telegram-init-data") ?? "";
      const initUser = await verifyInitData(rawTelegram);
      const authUser = await verifyConfirmedAuthUser(auth.toLowerCase().startsWith("bearer ") ? auth.slice(7).trim() : "");
      const telegramProfile = await ensureUser(initUser);
      await enforceApiRateLimits(telegramProfile, req.method, path);
      const { data: unlinked, error } = await sb.from("users").update({ auth_user_id: null, email: null, email_verified_at: null })
        .eq("id", telegramProfile.id).eq("auth_user_id", authUser.id).select("id").maybeSingle();
      if (error) throw dbError(error);
      if (!unlinked) throw new HttpError(409, "Цей email-акаунт уже не прив’язаний до поточного профілю");
      await audit(telegramProfile.telegram_id ?? null, "browser_account_unlinked", String(telegramProfile.id), {});
      return json({ ok: true });
    }
    let user: Any;
    if (auth.toLowerCase().startsWith("bearer ")) {
      user = await verifyBrowserSession(auth.slice(7).trim());
    } else {
      const raw = req.headers.get("x-telegram-init-data") ?? (auth.toLowerCase().startsWith("tma ") ? auth.slice(4) : "");
      const initUser = await verifyInitData(raw);
      user = await ensureUser(initUser);
    }
    await applyReferralConversion(user, req.headers.get("x-referral-click-id"));
    await enforceApiRateLimits(user, req.method, path);
    return json(await route(req.method, path, { user, body, q: url.searchParams }));
  } catch (e) {
    if (e instanceof HttpError) return json({ error: e.message }, e.status, e.retryAfterSeconds ? { "Retry-After": String(e.retryAfterSeconds) } : {});
    console.error(e);
    return json({ error: "Внутрішня помилка сервера" }, 500);
  }
});
