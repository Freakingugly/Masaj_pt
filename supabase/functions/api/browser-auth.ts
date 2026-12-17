export type AuthFailure = (status: number, message: string) => never;

// Kept independent of the Edge Function router so this security-sensitive
// authentication path can be type-checked in CI without legacy router errors.
export async function verifyConfirmedAuthUser(
  sb: any,
  token: string,
  fail: AuthFailure,
): Promise<any> {
  if (!token) fail(401, "Не авторизовано");
  const { data, error } = await sb.auth.getUser(token);
  const authUser = data?.user;
  if (error || !authUser) fail(401, "Сесія браузера недійсна або завершилася");
  if (!authUser.email_confirmed_at) fail(403, "Підтвердіть електронну пошту перед входом");
  const email = (authUser.email ?? "").trim().toLowerCase();
  if (!email) fail(403, "Для цього облікового запису не знайдено підтверджену пошту");
  return authUser;
}

export async function verifyBrowserSession(
  sb: any,
  token: string,
  fail: AuthFailure,
): Promise<any> {
  const authUser = await verifyConfirmedAuthUser(sb, token, fail);
  const { data: profile, error: profileError } = await sb.from("users")
    .select("*").eq("auth_user_id", authUser.id).maybeSingle();
  if (profileError) fail(503, "Не вдалося перевірити профіль користувача");
  if (!profile) fail(403, "Обліковий запис ще не повʼязаний із профілем Masaj.pt");

  const verifiedEmail = (authUser.email ?? "").trim().toLowerCase();
  if ((profile.email ?? "").trim().toLowerCase() !== verifiedEmail ||
      !profile.email_verified_at) {
    const { data: updated, error: updateError } = await sb.from("users")
      .update({ email: verifiedEmail, email_verified_at: authUser.email_confirmed_at })
      .eq("id", profile.id).select("*").single();
    if (updateError || !updated) fail(503, "Не вдалося оновити підтверджену пошту профілю");
    return updated;
  }
  return profile;
}


export async function linkTelegramProfile(
  sb: any,
  telegramProfile: any,
  authUser: any,
  fail: AuthFailure,
): Promise<any> {
  const { data: currentLink, error: lookupError } = await sb.from("users")
    .select("id,auth_user_id,email").eq("id", telegramProfile.id).single();
  if (lookupError || !currentLink) fail(503, "Не вдалося перевірити профіль Telegram");
  if (currentLink.auth_user_id && currentLink.auth_user_id !== authUser.id) {
    fail(409, "До цього профілю Telegram уже привʼязано інший обліковий запис");
  }
  const { data: alreadyLinked, error: linkedError } = await sb.from("users")
    .select("id").eq("auth_user_id", authUser.id).maybeSingle();
  if (linkedError) fail(503, "Не вдалося перевірити привʼязку облікового запису");
  if (alreadyLinked && alreadyLinked.id !== telegramProfile.id) {
    fail(409, "Цей обліковий запис уже привʼязано до іншого профілю Masaj.pt");
  }
  const email = (authUser.email ?? "").trim().toLowerCase();
  const { data: linked, error: linkError } = await sb.from("users")
    .update({ auth_user_id: authUser.id, email, email_verified_at: authUser.email_confirmed_at })
    .eq("id", telegramProfile.id).select("id,full_name,role,email").single();
  if (linkError || !linked) {
    if (linkError?.code === "23505") fail(409, "Ця пошта вже використовується іншим профілем");
    fail(503, "Не вдалося привʼязати облікові записи");
  }
  return { profile: linked, email };
}
