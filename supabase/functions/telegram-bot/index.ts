import {
  sb, tg, esc, ensureUser, loadAppointment, appointmentBody, decideAppointment, canManage, MINI_APP_URL,
} from "./shared.ts";

// deno-lint-ignore no-explicit-any
type Any = any;

const SECRET = Deno.env.get("TELEGRAM_WEBHOOK_SECRET") ?? "";
const STATE_TTL_MS = 24 * 3600 * 1000;
const QUICK_REASONS: Record<string, string | null> = { b: "Зайнятий час", m: "Потрібне перенесення", n: null };

const webAppKeyboard = { inline_keyboard: [
  [{ text: "🗓 Записатися на масаж", web_app: { url: MINI_APP_URL } }],
  [{ text: "🤝 Партнерський розділ", web_app: { url: MINI_APP_URL + "?open=partners" } }],
] };
const partnerWebAppKeyboard = { inline_keyboard: [[{ text: "🤝 Відкрити партнерський кабінет", web_app: { url: MINI_APP_URL + "?open=partners" } }]] };
const BOT_COMMANDS = [
  { command: "start", description: "Відкрити Masaj.pt" },
  { command: "partner", description: "Партнерський розділ і кабінет" },
  { command: "help", description: "Допомога та команди бота" },
  { command: "stop", description: "Завершити діалог із пацієнтом" },
];

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("ok");
  // Telegram sends the secret we passed in setWebhook; without it anyone could fake button presses.
  if (!SECRET || req.headers.get("x-telegram-bot-api-secret-token") !== SECRET) {
    return new Response("forbidden", { status: 403 });
  }
  let update: Any;
  try { update = await req.json(); } catch { return new Response("bad request", { status: 400 }); }
  const telegramId = Number(update.callback_query?.from?.id ?? update.message?.from?.id ?? 0);
  if (telegramId > 0) {
    const { data, error } = await sb.rpc("consume_api_rate_limit", {
      p_bucket_key: `telegram:${telegramId}:updates`,
      p_limit: 60,
      p_window_seconds: 60,
    });
    if (error) {
      console.error("Telegram bot rate limit check failed", error);
    } else {
      const limit = Array.isArray(data) ? data[0] : data;
      if (limit?.allowed === false) {
        if (update.callback_query?.id) {
          await tg("answerCallbackQuery", {
            callback_query_id: update.callback_query.id,
            text: "Забагато дій за короткий час. Спробуйте трохи пізніше.",
            show_alert: true,
          });
        }
        console.warn("Telegram bot update rate limited", telegramId);
        return new Response("ok");
      }
    }
  }
  try {
    if (update.callback_query) await onCallback(update.callback_query);
    else if (update.message) await onMessage(update.message);
  } catch (e) {
    console.error("update error", e);
  }
  return new Response("ok"); // always 200 so Telegram does not retry
});

async function setState(telegramId: number, state: string, payload: Record<string, unknown>) {
  await sb.from("bot_states").upsert({ telegram_id: telegramId, state, payload, updated_at: new Date().toISOString() });
}
async function clearState(telegramId: number) {
  await sb.from("bot_states").delete().eq("telegram_id", telegramId);
}

async function refreshCard(chatId: number | undefined, messageId: number | undefined, L: Any, statusLine: string) {
  if (!chatId || !messageId) return;
  await tg("editMessageText", {
    chat_id: chatId, message_id: messageId, parse_mode: "HTML",
    text: `📋 <b>Заявка на масаж</b>\n${appointmentBody(L)}\n\n${statusLine}`,
    reply_markup: { inline_keyboard: [[{ text: "💬 Написати пацієнту", callback_data: `ap:w:${L.a.id}` }]] },
  });
}

async function finalizeRejection(actor: Any, id: string, reason: string | null, ctx: Any) {
  const res = await decideAppointment(actor, id, "reject", reason);
  await clearState(actor.telegram_id);
  if (!res.ok) {
    await tg("sendMessage", { chat_id: actor.telegram_id, text: `⚠️ ${res.error}` });
    return;
  }
  await refreshCard(ctx?.chat_id, ctx?.message_id, res.L, `❌ <b>Заявку відхилено</b>${reason ? `: ${esc(reason)}` : ""}`);
  await tg("sendMessage", { chat_id: actor.telegram_id, text: "Заявку відхилено, слот звільнено. Пацієнта повідомлено." });
}

// ---------------- callbacks ----------------
async function onCallback(cq: Any) {
  const from = cq.from;
  const actor = await ensureUser(from);
  const chatId: number | undefined = cq.message?.chat?.id;
  const msgId: number | undefined = cq.message?.message_id;
  const answer = (text?: string, alert = false) =>
    tg("answerCallbackQuery", { callback_query_id: cq.id, ...(text ? { text, show_alert: alert } : {}) });

  const [kind, act, id] = String(cq.data ?? "").split(":");
  if (!id || !/^[0-9a-f-]{36}$/i.test(id)) { await answer(); return; }

  const L = await loadAppointment(id);
  if (!L) { await answer("Заявку не знайдено", true); return; }
  if (!canManage(actor, L)) { await answer("Немає доступу до цієї заявки", true); return; }

  // confirm
  if (kind === "ap" && act === "c") {
    const res = await decideAppointment(actor, id, "confirm");
    if (!res.ok) { await answer(res.error, true); return; }
    await answer("Підтверджено");
    await refreshCard(chatId, msgId, res.L, "✅ <b>Запис підтверджено</b>");
    return;
  }

  // reject: ask for reason
  if (kind === "ap" && act === "r") {
    if (L.a.status !== "pending") { await answer("Заявку вже оброблено", true); return; }
    await setState(from.id, "awaiting_rejection_reason", { appointment_id: id, chat_id: chatId, message_id: msgId });
    await answer();
    await tg("sendMessage", {
      chat_id: from.id,
      text: "Вкажіть причину відмови текстом або оберіть швидкий варіант:",
      reply_markup: { inline_keyboard: [[
        { text: "Зайнятий час", callback_data: `rr:b:${id}` },
        { text: "Перенесення", callback_data: `rr:m:${id}` },
        { text: "Без коментаря", callback_data: `rr:n:${id}` },
      ]] },
    });
    return;
  }

  // quick rejection reason
  if (kind === "rr") {
    if (!(act in QUICK_REASONS)) { await answer(); return; }
    const { data: st } = await sb.from("bot_states").select("payload").eq("telegram_id", from.id).maybeSingle();
    const ctx = st?.payload?.appointment_id === id ? st.payload : null;
    await answer();
    await finalizeRejection(actor, id, QUICK_REASONS[act], ctx);
    return;
  }

  // contact the patient
  if (kind === "ap" && act === "w") {
    await answer();
    const pt = L.patient;
    const digits = String(L.a.patient_phone ?? "").replace(/\D/g, "");
    const linkRows: Any[] = [];
    if (pt?.telegram_id > 0) linkRows.push([{ text: "👤 Профіль у Telegram", url: `tg://user?id=${pt.telegram_id}` }]);
    if (digits) linkRows.push([{ text: "📞 Відкрити за номером", url: `https://t.me/+${digits}` }]);
    const bridgeRow = [{ text: "💬 Написати через бота", callback_data: `br:s:${id}` }];
    const text = `Звʼязок з пацієнтом <b>${esc(L.a.patient_full_name)}</b>.\n` +
      "Прямі посилання працюють, лише якщо це дозволяють налаштування приватності пацієнта; через бота можна написати завжди.";
    let r = await tg("sendMessage", { chat_id: from.id, parse_mode: "HTML", text, reply_markup: { inline_keyboard: [...linkRows, bridgeRow] } });
    if (!r.ok) {
      // e.g. BUTTON_USER_PRIVACY_RESTRICTED: fall back to the bot bridge (+ phone link) only
      r = await tg("sendMessage", { chat_id: from.id, parse_mode: "HTML", text, reply_markup: { inline_keyboard: [...linkRows.filter((r2) => String(r2[0].url).startsWith("https://")), bridgeRow] } });
      if (!r.ok) await tg("sendMessage", { chat_id: from.id, parse_mode: "HTML", text, reply_markup: { inline_keyboard: [bridgeRow] } });
    }
    return;
  }

  // start the bot bridge
  if (kind === "br" && act === "s") {
    const pt = L.patient;
    if (!pt || pt.telegram_id <= 0) { await answer("У пацієнта немає Telegram-акаунта", true); return; }
    const sent = await tg("sendMessage", {
      chat_id: pt.telegram_id, parse_mode: "HTML",
      text: `💬 Майстер <b>${esc(L.specialist?.display_name)}</b> бажає звʼязатися з приводу вашого запису. Просто напишіть відповідь у цьому чаті. /stop — завершити діалог.`,
    });
    if (!sent.ok) {
      await answer("Пацієнт ще не запускав бота, повідомлення не доставлено. Скористайтеся за номером телефону.", true);
      return;
    }
    await setState(from.id, "bridge", { appointment_id: id, peer: pt.telegram_id, role: "staff" });
    await setState(pt.telegram_id, "bridge", { appointment_id: id, peer: from.id, role: "patient" });
    await answer();
    await tg("sendMessage", {
      chat_id: from.id,
      text: "Режим чату з пацієнтом увімкнено. Усі ваші наступні повідомлення буде надіслано пацієнту. /stop — завершити.",
    });
    return;
  }

  await answer();
}

// ---------------- messages ----------------
async function onMessage(msg: Any) {
  const from = msg.from;
  if (!from || msg.chat?.type !== "private") return;
  const user = await ensureUser(from);
  const text: string | undefined = typeof msg.text === "string" ? msg.text : undefined;

  const normalizePhone = (raw: string): string | null => {
    const digits = raw.replace(/\D/g, "");
    if (/^0\d{9}$/.test(digits)) return "+38" + digits;
    if (/^380\d{9}$/.test(digits)) return "+" + digits;
    if (/^\d{10,15}$/.test(digits)) return "+" + digits;
    return null;
  };
  const contact = msg.contact;
  if (contact) {
    const { data: state } = await sb.from("bot_states").select("*").eq("telegram_id", from.id).maybeSingle();
    if (!["awaiting_phone_verification", "awaiting_partner_owner_contact"].includes(state?.state ?? "")) {
      await tg("sendMessage", { chat_id: from.id, text: "Зараз немає активного запиту на підтвердження номера. Відкрийте в Masaj.pt пункт «Підтвердити номер телефону» та повторно натисніть кнопку в Telegram." });
      return;
    }
    if (Number(contact.user_id) !== Number(from.id)) {
      await tg("sendMessage", { chat_id: from.id, text: "Потрібно поділитися саме власним контактом через кнопку Telegram, а не пересланою карткою контакту." });
      return;
    }
    const phone = normalizePhone(String(contact.phone_number ?? ""));
    if (!phone) {
      await tg("sendMessage", { chat_id: from.id, text: "Не вдалося розпізнати номер. Перевірте контакт Telegram і спробуйте ще раз." });
      return;
    }
    if (state.state === "awaiting_phone_verification") {
      const { data: duplicatePhone, error: duplicateError } = await sb.from("users")
        .select("id").eq("phone", phone).not("phone_verified_at", "is", null).neq("id", user.id).limit(1).maybeSingle();
      if (duplicateError) {
        console.error("phone verification duplicate lookup failed", duplicateError);
        await tg("sendMessage", { chat_id: from.id, text: "Не вдалося перевірити номер. Спробуйте ще раз трохи пізніше." });
        return;
      }
      if (duplicatePhone) {
        await tg("sendMessage", { chat_id: from.id, text: "Цей номер уже прив’язаний до іншого профілю Masaj.pt. Якщо це ваш старий акаунт, зверніться до підтримки, щоб об’єднати профілі." });
        return;
      }
      const { error: updateError } = await sb.from("users").update({ phone, phone_verified_at: new Date().toISOString() }).eq("id", user.id);
      if (updateError) {
        console.error("phone verification update failed", updateError);
        await tg("sendMessage", { chat_id: from.id, text: "Не вдалося зберегти номер у профілі. Спробуйте ще раз." });
        return;
      }
      await clearState(from.id);
      await tg("sendMessage", { chat_id: from.id, text: "✅ Номер телефону підтверджено та збережено у вашому профілі Masaj.pt.", reply_markup: { remove_keyboard: true } });
      return;
    }
    if (state.state !== "awaiting_partner_owner_contact") {
      await tg("sendMessage", { chat_id: from.id, text: "Цей контакт зараз не очікується. Відкрийте підтвердження номера у профілі Masaj.pt та спробуйте ще раз." });
      return;
    }
    const claimId = String(state.payload?.claim_id ?? "");
    const { data: claim, error: claimError } = await sb.from("partner_owner_claims")
      .select("id,phone_normalized,status,expires_at,partner_profiles(display_name)")
      .eq("id", claimId).eq("status", "pending").maybeSingle();
    if (claimError || !claim || new Date(claim.expires_at).getTime() <= Date.now()) {
      await clearState(from.id);
      await tg("sendMessage", { chat_id: from.id, text: "Запрошення недійсне або термін його дії завершився. Попросіть адміністратора створити нове." });
      return;
    }
    if (phone !== claim.phone_normalized) {
      await tg("sendMessage", { chat_id: from.id, text: "Цей номер не збігається з номером, на який створено партнерське запрошення. Надішліть правильний контакт або попросіть адміністратора перевірити номер." });
      return;
    }
    const { error: phoneError } = await sb.from("users").update({ phone, phone_verified_at: new Date().toISOString() }).eq("id", user.id);
    if (phoneError) {
      console.error("partner claim phone update failed", phoneError);
      await tg("sendMessage", {
        chat_id: from.id,
        text: phoneError.code === "23505"
          ? "Цей номер уже прив’язаний до іншого профілю Masaj.pt. Передача партнерського профілю зупинена. Зверніться до підтримки, щоб об’єднати профілі."
          : "Не вдалося зберегти підтверджений номер у профілі. Передача партнерського профілю не виконана. Спробуйте ще раз пізніше.",
      });
      return;
    }
    const { data: claimed, error: rpcError } = await sb.rpc("claim_partner_owner", {
      p_claim_id: claimId, p_user_id: user.id, p_phone_normalized: phone,
    });
    if (rpcError || !Array.isArray(claimed) || !claimed[0]) {
      console.error("partner owner claim failed", rpcError);
      await tg("sendMessage", { chat_id: from.id, text: "Не вдалося завершити передачу партнерського профілю. Спробуйте ще раз або зверніться до адміністратора." });
      return;
    }
    await clearState(from.id);
    const profile = claimed[0];
    await sb.from("user_notifications").insert({
      recipient_user_id: user.id, notification_type: "partner_owner_claimed",
      title: "Ви стали власником партнера",
      body: "Вам передано партнерський профіль «" + profile.display_name + "». Ваше реферальне посилання вже активне.",
      data: { partner_profile_id: profile.partner_profile_id, referral_url: profile.referral_code ? "https://masaj-pt.pages.dev/?ref=" + profile.referral_code : null },
      dedupe_key: "partner-owner-claimed:" + profile.partner_profile_id,
    });
    await tg("sendMessage", {
      chat_id: from.id,
      text: "🎉 Готово! Ви стали власником партнера «" + esc(profile.display_name) + "». Реферальне посилання вже створене, а доступ до керування партнером з’явиться в Masaj.pt.",
      reply_markup: { remove_keyboard: true },
    });
    return;
  }

  const { data: st } = await sb.from("bot_states").select("*").eq("telegram_id", from.id).maybeSingle();
  const fresh = !!st && Date.now() - Date.parse(st.updated_at) < STATE_TTL_MS;
  if (st && !fresh) await clearState(from.id);

  if (text?.startsWith("/start")) {
    await tg("setMyCommands", { commands: BOT_COMMANDS });
    if (st) await clearState(from.id);
    const startParam = text.split(" ")[1] || "";
    if (startParam === "verifyphone") {
      await setState(from.id, "awaiting_phone_verification", {});
      await tg("sendMessage", {
        chat_id: from.id,
        text: "Щоб підтвердити номер у вашому профілі Masaj.pt, поділіться власним контактом через кнопку нижче. Ми не приймаємо переслані контакти.",
        reply_markup: { keyboard: [[{ text: "📱 Підтвердити номер телефону", request_contact: true }]], resize_keyboard: true, one_time_keyboard: true },
      });
      return;
    }
    const claimToken = startParam.startsWith("partnerclaim_") ? startParam.slice("partnerclaim_".length) : "";
    if (/^[0-9a-f]{48}$/i.test(claimToken)) {
      const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(claimToken));
      const tokenHash = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
      const { data: claim } = await sb.from("partner_owner_claims")
        .select("id,phone_normalized,expires_at,partner_profiles(display_name)")
        .eq("token_hash", tokenHash).eq("status", "pending").maybeSingle();
      if (claim && new Date(claim.expires_at).getTime() > Date.now()) {
        await setState(from.id, "awaiting_partner_owner_contact", { claim_id: claim.id });
        await tg("sendMessage", {
          chat_id: from.id,
          text: "Вас запросили стати власником партнера «" + esc(claim.partner_profiles?.display_name) + "» у Masaj.pt. Щоб підтвердити, поділіться власним номером телефону через кнопку нижче. Ми звіримо його із запрошенням.",
          reply_markup: { keyboard: [[{ text: "📱 Підтвердити мій номер телефону", request_contact: true }]], resize_keyboard: true, one_time_keyboard: true },
        });
        return;
      }
      await tg("sendMessage", { chat_id: from.id, text: "Партнерське запрошення не знайдено або воно прострочене. Попросіть адміністратора надіслати нове.", reply_markup: webAppKeyboard });
      return;
    }
    const staff = ["specialist", "admin"].includes(user.role) ? "\\n\\nВи маєте роль «" + user.role + "». Заявки приходять сюди, управління — у розділі «Кабінет» застосунку." : "";
    await tg("sendMessage", {
      chat_id: from.id,
      text: "Вітаю! 🌿 Це бот запису на масаж. Натисніть кнопку нижче, щоб обрати майстра, послугу та зручний час." + staff,
      reply_markup: webAppKeyboard,
    });
    return;
  }

  if (text?.startsWith("/partner")) {
    if (st?.state === "bridge") {
      await clearState(from.id);
      if (st.payload?.peer) await clearState(st.payload.peer);
    }
    await tg("sendMessage", {
      chat_id: from.id,
      text: user.role === "partner"
        ? "🤝 Відкрийте партнерський кабінет Masaj.pt, щоб керувати профілем, запрошеннями та командою (якщо для вашої категорії доступне керування командою)."
        : "🤝 Відкрийте партнерський розділ Masaj.pt, щоб подати заявку на партнерство, переглянути запрошення або керувати партнерським профілем.",
      reply_markup: partnerWebAppKeyboard,
    });
    return;
  }

  if (text?.startsWith("/help")) {
    await tg("sendMessage", {
      chat_id: from.id,
      text: "Команди Masaj.pt:\n/start — відкрити застосунок\n/partner — партнерський розділ і кабінет\n/stop — завершити діалог із пацієнтом.\n\nДля запису на масаж натисніть кнопку нижче.",
      reply_markup: webAppKeyboard,
    });
    return;
  }

  if (text === "/stop" || text === "/cancel") {
    if (st) {
      await clearState(from.id);
      const peer = st.payload?.peer;
      if (st.state === "bridge" && peer) {
        await clearState(peer);
        await tg("sendMessage", { chat_id: peer, text: "Діалог завершено." });
      }
    }
    await tg("sendMessage", { chat_id: from.id, text: "Готово.", reply_markup: webAppKeyboard });
    return;
  }

  if (fresh && st!.state === "awaiting_rejection_reason" && text) {
    const reason = text.trim().slice(0, 300);
    await finalizeRejection(user, st!.payload.appointment_id, reason || null, st!.payload);
    return;
  }

  if (fresh && st!.state === "bridge") {
    const peer: number | undefined = st!.payload?.peer;
    if (peer) {
      const label = st!.payload.role === "staff" ? "💬 <b>Майстер</b>" : "💬 <b>Пацієнт</b>";
      const r = text
        ? await tg("sendMessage", { chat_id: peer, parse_mode: "HTML", text: `${label}:\n${esc(text)}` })
        : await tg("copyMessage", { chat_id: peer, from_chat_id: from.id, message_id: msg.message_id });
      if (!r.ok) {
        await tg("sendMessage", { chat_id: from.id, text: "⚠️ Не вдалося доставити повідомлення." });
      } else {
        // keep both sides of the dialog alive
        await setState(from.id, "bridge", st!.payload);
        const { data: ps } = await sb.from("bot_states").select("payload").eq("telegram_id", peer).maybeSingle();
        if (ps) await setState(peer, "bridge", ps.payload);
      }
      return;
    }
  }

  await tg("sendMessage", {
    chat_id: from.id,
    text: "Щоб записатися на масаж, відкрийте застосунок 👇",
    reply_markup: webAppKeyboard,
  });
}
