import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
const js = await readFile(new URL("../js/app.js", import.meta.url), "utf8");
const actionDispatcherModule = await readFile(new URL("../js/modules/actions.js", import.meta.url), "utf8");
const patientActionsModule = await readFile(new URL("../js/modules/patient-actions.js", import.meta.url), "utf8");
const specialistActionsModule = await readFile(new URL("../js/modules/specialist-actions.js", import.meta.url), "utf8");
const adminActionsModule = await readFile(new URL("../js/modules/admin-actions.js", import.meta.url), "utf8");
const navigationActionsModule = await readFile(new URL("../js/modules/navigation-actions.js", import.meta.url), "utf8");
const actionsModule = [actionDispatcherModule,patientActionsModule,specialistActionsModule,adminActionsModule,navigationActionsModule].join("\n");
const locationModule = await readFile(new URL("../js/modules/location.js", import.meta.url), "utf8");
const apiModule = await readFile(new URL("../js/modules/api-client.js", import.meta.url), "utf8");
const referralModule = await readFile(new URL("../js/modules/referral.js", import.meta.url), "utf8");
const authModule = await readFile(new URL("../js/modules/auth.js", import.meta.url), "utf8");
const reviewsModule = await readFile(new URL("../js/modules/reviews.js", import.meta.url), "utf8");
const utilsModule = await readFile(new URL("../js/modules/utils.js", import.meta.url), "utf8");
const bookingViewsModule = await readFile(new URL("../js/modules/booking-views.js", import.meta.url), "utf8");
const patientModule = await readFile(new URL("../js/modules/patient-area.js", import.meta.url), "utf8");
const specialistModule = await readFile(new URL("../js/modules/specialist-area.js", import.meta.url), "utf8");
const adminModule = await readFile(new URL("../js/modules/admin-area.js", import.meta.url), "utf8");
const informationModule = await readFile(new URL("../js/modules/information-views.js", import.meta.url), "utf8");
const partnerModule = await readFile(new URL("../js/modules/partner-area.js", import.meta.url), "utf8");
const notificationModule = await readFile(new URL("../js/modules/notification-area.js", import.meta.url), "utf8");
const eventsModule = await readFile(new URL("../js/modules/events.js", import.meta.url), "utf8");
const apiSource = await readFile(new URL("../supabase/functions/api/index.ts", import.meta.url), "utf8");
const fkIndexMigration = await readFile(new URL("../supabase/migrations/20261221083642_add_missing_foreign_key_indexes.sql", import.meta.url), "utf8");
const phoneVerificationMigration = await readFile(new URL("../supabase/migrations/20261228074833_track_verified_phone_status.sql", import.meta.url), "utf8");
const salonAppointmentMigration = await readFile(new URL("../supabase/migrations/20261228122825_persist_salon_on_appointments.sql", import.meta.url), "utf8");
const trainingCenterMigration = await readFile(new URL("../supabase/migrations/20261221094004_training_center_courses.sql", import.meta.url), "utf8");
const trainingInstructorInviteMigration = await readFile(new URL("../supabase/migrations/20261221094037_training_center_instructor_invites.sql", import.meta.url), "utf8");
const atomicTrainingEnrollmentMigration = await readFile(new URL("../supabase/migrations/20261221095210_atomic_training_course_enrollment.sql", import.meta.url), "utf8");
const trainingCenterIndexMigration = await readFile(new URL("../supabase/migrations/20261221095418_training_center_foreign_key_indexes.sql", import.meta.url), "utf8");
const salonServiceMigration = await readFile(new URL("../supabase/migrations/20261221120621_salon_owned_service_catalog.sql", import.meta.url), "utf8");
const salonServiceIsolationMigration = await readFile(new URL("../supabase/migrations/20261223100000_isolate_salon_service_catalog_fields.sql", import.meta.url), "utf8");
const brandProductMigration = await readFile(new URL("../supabase/migrations/20261221121738_partner_brand_product_catalog.sql", import.meta.url), "utf8");
const partnerOwnerClaimMigration = await readFile(new URL("../supabase/migrations/20261218140000_promote_owner_role_after_claim.sql", import.meta.url), "utf8");
const browserAuthSource = await readFile(new URL("../supabase/functions/api/browser-auth.ts", import.meta.url), "utf8");
const telegramBotSource = await readFile(new URL("../supabase/functions/telegram-bot/index.ts", import.meta.url), "utf8");
assert.match(apiSource, /async function loadPair\(user: Any, specialistId: unknown, serviceId: unknown, salonProfileId\?: unknown\)/, "loadPair supports both personal specialist services and validated salon-owned services");
assert.equal((apiSource.match(/await loadPair\(user,/g) || []).length, 3, "all availability and booking routes pass the authenticated user to loadPair");
const apiShared = await readFile(new URL("../supabase/functions/api/shared.ts", import.meta.url), "utf8");
const scheduleGuardsSource = await readFile(new URL("../supabase/functions/api/schedule-guards.mjs", import.meta.url), "utf8");
const css = await readFile(new URL("../css/styles.css", import.meta.url), "utf8");
const renderedActionSources = [js, bookingViewsModule, patientModule, specialistModule, adminModule, informationModule].join("\n");
const renderedActions = new Set([...renderedActionSources.matchAll(/data-a=["']([^"']+)["']/g)].map(match => match[1]));
const actionHandlerSources = [actionsModule, eventsModule].join("\n");
const handledActions = new Set([
  ...[...actionHandlerSources.matchAll(/(?:a\s*===?\s*["']([^"']+)["']|case\s+["']([^"']+)["'])/g)].map(match => match[1] || match[2]),
  ...[...eventsModule.matchAll(/dataset\.a\s*===?\s*["']([^"']+)["']/g)].map(match => match[1]),
]);
const missingActionHandlers = [...renderedActions].filter(action => !handledActions.has(action));
assert.deepEqual(missingActionHandlers, [], "Every rendered data-a button/control has a matching action or event handler");
for (const [moduleName, source] of [["patient", patientActionsModule], ["specialist", specialistActionsModule], ["admin", adminActionsModule], ["navigation", navigationActionsModule]]) {
  const handledSet = source.match(/const handled=new Set\(\[([\s\S]*?)\]\)/);
  if (!handledSet) continue;
  const declared = new Set([...handledSet[1].matchAll(/["']([^"']+)["']/g)].map(match => match[1]));
  const branches = new Set([...source.matchAll(/a\s*===?\s*["']([^"']+)["']/g)].map(match => match[1]));
  assert.deepEqual([...declared].filter(action => !branches.has(action)), [], moduleName + " action allowlist contains no orphaned action IDs");
}

const partnerRenderedActions = new Set([...partnerModule.matchAll(/data-partner-action=["']([^"']+)["']/g)].map(match => match[1]));
const partnerHandledActions = new Set([...partnerModule.matchAll(/action\s*===?\s*["']([^"']+)["']/g)].map(match => match[1]));
assert.deepEqual([...partnerRenderedActions].filter(action => !partnerHandledActions.has(action)), [], "Every rendered partner action has a click handler");
assert.ok(partnerModule.includes("Promise.allSettled") && partnerModule.includes("partnerLoadErrors"), "Partner data loading is resilient: one failed panel request cannot block the whole signed-in app");
assert.ok(partnerModule.includes("partnerProfileOf") && partnerModule.includes("Створити команду") && partnerModule.includes("partner-profile-missing"), "Salon and SPA partners see team setup actions even when the related profile shape varies, and missing membership is explained");
assert.ok(partnerModule.includes("teamCreated") && partnerModule.includes("otherMembers>0") && partnerModule.includes("'До команди'"), "Salon team button switches to the enter-team label once members, specialists, or invitations exist");
assert.ok(partnerModule.includes("const me=await api('/me').catch") && partnerModule.includes("partner role refresh failed"), "Accepting a partner invitation refreshes the authenticated role before navigation is rendered");
assert.ok(partnerModule.includes("data-partner-action=\"reload\"") && partnerModule.includes("action==='reload'") && partnerModule.includes("retry-team"), "Partner cabinet exposes working retry actions when a panel or team request fails");
const renderedAuthActions = new Set([...js.matchAll(/data-auth-action=["']([^"']+)["']/g)].map(match => match[1]));
const handledAuthActions = new Set([...js.matchAll(/action\s*===?\s*["']([^"']+)["']/g)].map(match => match[1]));
assert.deepEqual([...renderedAuthActions].filter(action => !handledAuthActions.has(action)), [], "Every rendered browser and Telegram authentication action has a handler");
const renderedNotificationActions = new Set([...notificationModule.matchAll(/data-notification-action=["']([^"']+)["']/g)].map(match => match[1]));
const handledNotificationActions = new Set([...notificationModule.matchAll(/action\s*===?\s*["']([^"']+)["']/g)].map(match => match[1]));
assert.deepEqual([...renderedNotificationActions].filter(action => !handledNotificationActions.has(action)), [], "Every rendered notification action has a handler");

assert.ok(notificationModule.includes('data-notification-action="read-all"') && notificationModule.includes('data-notification-action="read"') && notificationModule.includes("open-invite"), "Notification center renders mark-read and safe invitation-opening controls");
assert.ok(apiSource.includes('case "GET /notifications"') && apiSource.includes('eq("recipient_user_id", user.id)') && apiSource.includes('case "POST /notifications/read"'), "Notification API lists and marks read only the authenticated user's notifications");
assert.ok(apiSource.includes('notification_type: "appointment_reschedule_requested"') && apiSource.includes('dedupeKey = "appointment-reschedule-request:"') && apiSource.includes("createInAppNotification") && apiSource.includes("sendTrackedTelegramNotification"), "Reschedule requests create an immediate deduplicated in-app alert and track Telegram delivery to the other participant");
assert.ok(apiSource.includes('notification_type: "appointment_reschedule_rejected"') && apiSource.includes("sendTrackedTelegramNotification"), "Rejected reschedule proposals notify the original requester in-app and through tracked Telegram delivery");
assert.ok(apiSource.includes('notification_type: "appointment_reschedule_accepted"') && apiSource.includes("sendTrackedTelegramNotification"), "Accepted reschedule proposals notify both appointment participants in-app and through tracked Telegram delivery");
const rescheduleRespondSource = apiSource.slice(apiSource.indexOf('case "POST /appointments/reschedule-request/respond"'), apiSource.indexOf('case "POST /appointments/cancel"'));
assert.ok(rescheduleRespondSource.includes('["specialist", "partner"].includes(user.role) && L.specialist?.user_id === user.id'), "Partner-role specialists can accept or reject reschedule requests for their own specialist profile");
const chatCloseSource = apiSource.slice(apiSource.indexOf('case "POST /chat/close"'), apiSource.indexOf('case "POST /chat/send"'));
assert.ok(chatCloseSource.includes('"partner"') && apiSource.includes('["specialist","partner","admin"].includes(user.role)'), "Partner-role specialists retain own appointment chat close and rejected-chat deletion actions");
assert.ok(apiSource.includes("can_close: [\"specialist\", \"partner\"].includes(user.role)") && patientModule.includes("a.can_close&&a.status==='completed'"), "Partner salon managers see the chat-close action when the backend grants team access");
assert.ok(apiSource.includes('path === "/auth/bootstrap"') && apiSource.includes('verifyConfirmedAuthUser(') && apiSource.includes('auth_user_id: authUser.id') && apiSource.includes('role: "patient"'), "Confirmed browser users can create a patient profile without a Telegram account");
assert.ok(apiSource.includes('enforceRateLimit({ id: authUser.id, role: "patient" }, "auth-bootstrap", 5, 3600)'), "Browser profile bootstrap is rate-limited before any profile write");
assert.ok(apiSource.includes('normalizePhone(String(row.phone)) === phone') && apiSource.includes('emailOwner'), "Browser profile bootstrap prevents duplicate profiles by verified email and normalized phone");
assert.ok(js.includes('id="browser-profile-onboarding"') && js.includes("api('/auth/bootstrap'") && js.includes("S.browserNeedsProfile=true"), "Browser sign-in offers a profile onboarding form when no linked app profile exists");
assert.ok(js.includes("masaj_partner_invite_pending") && js.includes("openPartnerCabinet"), "Saved partner invitations automatically reopen the partner cabinet after browser onboarding");
assert.ok(js.includes('data-auth-action="logout"') && js.includes("action==='logout'"), "Browser profile onboarding lets users sign out safely");
assert.ok(js.includes("S.tab==='notifications'?notificationArea.view()") && js.includes("notificationArea.bind()") && js.includes("nav-badge"), "App renders notification center and unread count badge");
assert.ok(html.includes("styles.css?v=20261228.01") && html.includes("patient-area.js?v=20261228.02") && html.includes("specialist-area.js?v=20261228.03") && html.includes("specialist-actions.js?v=20261228.03") && html.includes("partner-area.js?v=20261228.01") && html.includes("navigation-actions.js?v=20261223.02") && html.includes("app.js?v=20261228.02") && html.includes("notification-area.js?v=20261218.02") && html.includes("admin-area.js?v=20261218.08") && html.includes("admin-actions.js?v=20261218.07"), "Updated static assets use new cache-busting versions so browsers load the latest UI");
assert.ok(js.includes("refreshVisibleNotifications") && js.includes("setInterval(refreshVisibleNotifications,8000)"), "Unread notification badge refreshes while the app remains open");
assert.ok(js.includes("await notificationArea.load()") && js.includes("else if(['partner','specialist'].includes(me.user.role)){await partnerArea.load();}") && js.includes("S.authMessage='';render();"), "Role-dependent data is loaded before the authenticated app is first rendered");
assert.ok(js.includes("const [me,cat]=await Promise.all([api('/me'),api('/catalog')])") && js.indexOf("S.authMessage='';render();") < js.indexOf("loadPublicReviews(1).then"), "Authenticated UI renders before optional public reviews and notification requests complete");
assert.ok(navigationActionsModule.includes('"more"') && navigationActionsModule.includes("if (a==='more')") && navigationActionsModule.includes("S.moreMenuOpen=false"), "More menu opens through the delegated action handler and closes when a destination is selected");
assert.ok(navigationActionsModule.includes("notifications:['patient','specialist','admin','moderator','partner']") && navigationActionsModule.includes("MasajNotificationAreaInstance.load()"), "All signed-in roles can open and load their notification center");
assert.ok(js.includes("patient:[['book'") && js.includes("partner:[['book'") && js.includes("partner:[['book','Знайти майстра'") && js.includes("moderator:[['moderation'"), "Patient and partner roles retain booking, appointments, profile and support navigation while moderator navigation stays limited to moderation and support");
assert.ok(navigationActionsModule.includes("book:['patient','partner','specialist','admin']") && navigationActionsModule.includes("mine:['patient','partner','specialist','admin']") && navigationActionsModule.includes("profile:['patient','partner']") && navigationActionsModule.includes("cab:['specialist','admin','partner']"), "Navigation access matrix explicitly preserves patient functions for partners and limits the specialist cabinet to staff roles");
assert.ok(phoneVerificationMigration.includes("phone_verified_at") && phoneVerificationMigration.includes("add column if not exists"), "Phone verification has a dedicated nullable timestamp instead of inferring verification from a saved booking phone");
assert.ok(apiSource.includes("phone_verified_at: user.phone_verified_at ?? null") && apiSource.includes("phone_verified_at: account.data?.phone_verified_at ?? null") && apiSource.includes("completed_services: completed") && apiSource.includes("accountUpdate.phone_verified_at = null"), "Booking a service cannot mark an unverified phone as verified and changing the saved number clears verification");
assert.ok(telegramBotSource.includes("phone, phone_verified_at: new Date().toISOString()"), "Only the Telegram self-contact confirmation flow marks the phone as verified");
assert.ok(telegramBotSource.includes('.not("phone_verified_at", "is", null).neq("id", user.id)') && apiSource.includes("if (user.phone_verified_at && phone)"), "Only verified phone numbers block duplicates and reveal phone-based invitations");
assert.ok(apiSource.includes('.eq("phone", targetPhone).not("phone_verified_at", "is", null)') && apiSource.includes('.eq("phone",phone).not("phone_verified_at","is",null)') && apiSource.includes('invitation.invite_method === "phone" && (!user.phone_verified_at') && apiSource.includes('if (!user.phone_verified_at || !phone'), "Phone-based partner and training-center invitations match only accounts with a verified phone");
assert.ok(apiSource.includes('case "GET /patient/profile"') && apiSource.includes('need(user, ["patient", "partner"])') && apiSource.includes('case "GET /staff/appointments"') && apiSource.includes("...managedIds"), "Backend preserves partner patient access and combines own specialist appointments with managed salon-team appointments");
assert.ok(apiSource.includes('Number.parseInt(q.get("offset") ?? "0", 10)') && apiSource.includes(".range(offset, offset + 199)") && apiSource.includes("has_more: (data ?? []).length === 200") && apiSource.includes("next_offset: offset + (data ?? []).length"), "Specialist appointment lists can page beyond the first 200 future and past records");
assert.ok(apiSource.includes('.order("id", { ascending: true }).range(offset, offset + 199)'), "Specialist appointment pagination uses a stable tie-breaker when multiple team members have bookings at the same time");
assert.ok(specialistModule.includes("staffFutureHasMore") && specialistModule.includes("staffPastHasMore") && specialistModule.includes('data-v="fetch"') && specialistActionsModule.includes("S.staffFutureNextOffset") && specialistActionsModule.includes("S.staffPastNextOffset"), "Specialist appointment history fetches subsequent server pages after locally visible records are exhausted");
assert.ok(apiSource.includes("async function requireSalonManager") && apiSource.includes("async function requireBrandManager") && apiSource.includes('["owner", "manager"].includes(data.member_role)'), "Salon and brand management endpoints require owner or manager membership rather than the global partner role alone");
assert.ok(apiSource.includes('if (!canManage && !instructor) throw new HttpError(403') && apiSource.includes('need(user, ["admin"]);'), "Training instructor access is limited to their assigned work and admin-only routes remain protected");
assert.ok(specialistModule.includes("S.partnerTeamSpecialists?.[0]?.id") && js.includes("role==='partner'&&isStaff()"), "Partner specialist cabinet selects an authorized team specialist and is hidden when no team specialist is available");
assert.ok(specialistModule.includes("const allowedIds=[...(S.me.specialist_id?[S.me.specialist_id]:[]),...(S.partnerTeamSpecialists||[]).map(x=>x.id)]") && specialistModule.includes("if(!allowedIds.includes(S.tsp))S.tsp=S.me.specialist_id||S.partnerTeamSpecialists?.[0]?.id||''"), "The selected specialist is reset when team membership or permissions change, preventing stale access to a removed team member");
assert.ok(apiSource.includes('role: "partner"') && apiSource.includes('has_partner_access') && apiSource.includes('body.role === "partner"'), "Partner role is granted after active membership and can only be manually assigned to active partner members");
assert.ok(apiSource.includes('invite_method: targetPhone ? "phone" : "link"') && apiSource.includes('target_phone_normalized: targetPhone') && apiSource.includes('invitation.invite_method === "phone"'), "Admin partner invitations can be bound to a verified phone without requiring a confirmed email");
assert.ok(partnerOwnerClaimMigration.includes("update public.users") && partnerOwnerClaimMigration.includes("set role='partner'") && partnerOwnerClaimMigration.includes("u.id=p_user_id and u.role='patient'"), "Phone-based ownership claims grant partner access to patients while preserving existing staff roles");
assert.ok(telegramBotSource.includes("if (phoneError)") && telegramBotSource.includes('phoneError.code === "23505"') && telegramBotSource.includes("Передача партнерського профілю зупинена"), "Owner claim stops if the verified phone cannot be saved, preventing duplicate-phone ownership transfers");
assert.ok(apiSource.includes('query.in("invite_method", ["link", "phone"]).eq("token_hash", hash)'), "Phone-bound admin invitation links can be opened and accepted by their intended account");
assert.ok(adminActionsModule.includes("api('/admin/partner/owner-invitations'") && adminActionsModule.includes("phone:phone.trim()"), "Admin owner transfer uses the phone-confirmation claim flow");
assert.ok(adminModule.includes("u.role==='partner'||(u.role==='patient'&&u.has_partner_access)") && js.includes("partner:[['book'") && navigationActionsModule.includes("partners:['patient','specialist','admin','moderator','partner']"), "Partner role receives the partner cabinet and admin role selector only exposes it to active members");
assert.ok(navigationActionsModule.includes("profile:['patient','partner']") && navigationActionsModule.includes("moderation:['admin','moderator']") && navigationActionsModule.includes("admin:['admin']") && navigationActionsModule.includes("cab:['specialist','admin','partner']") && navigationActionsModule.includes("partnerTeamSpecialists"), "Navigation access matrix keeps patient profile, moderation and admin panel restricted while partner cabinet requires a linked team");
assert.ok(apiSource.includes('case "GET /patient/profile": {') && apiSource.includes('need(user, ["patient", "partner"]);'), "Partner accounts retain access to their own patient profile and service history");
assert.ok(apiSource.includes('const patientAccess = ["patient", "partner", "specialist"].includes(user.role) && L.a.patient_user_id === user.id') && apiSource.includes('["patient","partner","specialist","admin"].includes(user.role)'), "Partner accounts retain patient-side appointment chat access and chat deletion permissions");
assert.ok(navigationActionsModule.includes("S.me?.user?.role!=='admin'") && navigationActionsModule.includes("role==='specialist'?['req','cal','sch','services','profile','stats']:role==='admin'?['req','cal','sch','services']:role==='partner'&&(S.partnerTeamSpecialists||[]).length?['req','cal','sch','services',...(S.me?.specialist_id?['profile','stats']:[])]:S.me?.specialist_id?['req','cal','sch','services','profile','stats']:[]"), "Admin sub-tabs, manager team controls and own partner-specialist profile tabs are separately role-checked");
assert.ok(js.includes("const role=S.me.user.role;") && js.includes("const allNav=") && js.includes("nav-more-menu") && js.includes("nav-more-trigger") && js.includes("const moreItems=") && navigationActionsModule.includes("if (a==='more')") && navigationActionsModule.includes('"more"'), "Visible main navigation is generated from the signed-in user's role and secondary destinations open from the More menu");



assert.match(html, /<html lang="uk">/);
assert.match(html, /\.\/css\/styles\.css/);
assert.match(html, /\.\/js\/modules\/utils\.js/);
assert.match(html, /\.\/js\/modules\/location\.js/);
assert.match(html, /\.\/js\/modules\/api-client\.js/);
assert.match(html, /\.\/js\/modules\/auth\.js/);
assert.ok(html.indexOf("./js/modules/auth.js") < html.indexOf("./js/app.js"), "Browser auth module loads before main app");
assert.match(html, /\.\/js\/modules\/reviews\.js/);
assert.match(html, /\.\/js\/modules\/booking-views\.js/);
assert.match(html, /\.\/js\/modules\/patient-area\.js/);
assert.match(html, /\.\/js\/modules\/specialist-area\.js/);
assert.match(html, /\.\/js\/modules\/information-views\.js/);
assert.match(html, /\.\/js\/modules\/notification-area\.js/);
assert.match(html, /\.\/js\/modules\/patient-actions\.js/);
assert.match(html, /\.\/js\/modules\/specialist-actions\.js/);
assert.match(html, /\.\/js\/modules\/admin-actions\.js/);
assert.match(html, /\.\/js\/modules\/navigation-actions\.js/);
assert.match(html, /\.\/js\/modules\/actions\.js/);
assert.match(html, /\.\/js\/modules\/events\.js/);
assert.match(html, /\.\/js\/app\.js/);
assert.ok(html.indexOf("./js/modules/utils.js") < html.indexOf("./js/app.js"), "Utilities load before main app");
assert.ok(html.indexOf("./js/modules/location.js") < html.indexOf("./js/app.js"), "Location module loads before main app");
assert.ok(html.indexOf("./js/modules/api-client.js") < html.indexOf("./js/app.js"), "API client loads before main app");
assert.ok(html.indexOf("./js/modules/reviews.js") < html.indexOf("./js/app.js"), "Reviews module loads before main app");
assert.ok(html.indexOf("./js/modules/booking-views.js") < html.indexOf("./js/modules/patient-area.js"), "Booking views load before patient area");
assert.ok(html.indexOf("./js/modules/patient-area.js") < html.indexOf("./js/modules/specialist-area.js"), "Patient area loads before specialist area");
assert.ok(html.indexOf("./js/modules/specialist-area.js") < html.indexOf("./js/modules/admin-area.js"), "Specialist area loads before admin area");
assert.ok(html.indexOf("./js/modules/admin-area.js") < html.indexOf("./js/modules/information-views.js"), "Admin area loads before information views");
assert.ok(html.indexOf("./js/modules/information-views.js") < html.indexOf("./js/modules/patient-actions.js"), "View modules load before action handlers");
assert.ok(html.indexOf("./js/modules/patient-actions.js") < html.indexOf("./js/modules/actions.js"), "Patient actions load before dispatcher");
assert.ok(html.indexOf("./js/modules/specialist-actions.js") < html.indexOf("./js/modules/actions.js"), "Specialist actions load before dispatcher");
assert.ok(html.indexOf("./js/modules/admin-actions.js") < html.indexOf("./js/modules/actions.js"), "Admin actions load before dispatcher");
assert.ok(html.indexOf("./js/modules/navigation-actions.js") < html.indexOf("./js/modules/actions.js"), "Navigation actions load before dispatcher");
assert.ok(html.indexOf("./js/modules/actions.js") < html.indexOf("./js/modules/events.js"), "Action dispatcher loads before events module");
assert.ok(actionDispatcherModule.includes("MasajPatientActions") && actionDispatcherModule.includes("MasajSpecialistActions") && actionDispatcherModule.includes("MasajAdminActions") && actionDispatcherModule.includes("MasajNavigationActions"), "Dispatcher composes all four domain action modules");
assert.ok(patientActionsModule.includes("reschedule-respond") && specialistActionsModule.includes("reschedule-propose"), "Rescheduling actions are separated by patient and specialist roles");
assert.ok(adminActionsModule.includes("admin-service-delete") && navigationActionsModule.includes("legal-open"), "Admin and navigation actions are isolated");
assert.ok(patientActionsModule.includes('root.confirm') && patientActionsModule.includes('tg["showConfirm"]'), "Patient confirmations work in Telegram and browser mode");
assert.ok(specialistActionsModule.includes('root.confirm') && specialistActionsModule.includes('tg["showConfirm"]'), "Specialist confirmations work in Telegram and browser mode");
assert.ok(html.indexOf("./js/modules/events.js") < html.indexOf("./js/app.js"), "Events module loads before main app");
const utilsSandbox={window:{}};
vm.runInNewContext(utilsModule,utilsSandbox);
const utils=utilsSandbox.window.MasajUtils;
assert.equal(utils.esc("<script>"),"&lt;script&gt;");
assert.equal(utils.fd("2026-12-16"),"16.12.2026");
assert.equal(utils.money(125.4),"125 грн");
assert.equal(utils.phoneOk("+380501234567"),true);
assert.equal(utils.mask("0501234567"),"+380 (50) 123-45-67");
assert.equal(utils.ST.confirmed,"Підтверджено");
assert.ok(js.includes("window.MasajUtils"),"Main app imports shared utilities");
assert.ok(js.includes("window.MasajBookingViews.createBookingViews"),"Main app imports booking views module");
const bookingSandbox={window:{}};
vm.runInNewContext(bookingViewsModule,bookingSandbox);
const bookingPlace={region:"Кіровоградська",district:"Голованівський",settlement:"Голованівськ",mode:"studio"};
const bookingState={cat:{specialists:[{id:"spec-1",display_name:"Тестовий майстер",service_ids:[],service_options:[],places:[bookingPlace],credentials:[],credentials_media:[],review_preview:[],rating_count:0}]},locationFilter:"",regionFilter:"",off:0,days:[],date:null,slots:[],slot:null,spec:{display_name:"Тест",service_options:[]},svc:{title:"Масаж",price:500,duration_minutes:60},f:{name:"Тест",phone:"+380501234567",comment:""}};
const bookingViews=bookingSandbox.window.MasajBookingViews.createBookingViews({state:bookingState,escapeHtml:value=>String(value??""),money:value=>value+" грн",formatDate:value=>value,specialistPlaces:p=>p.places||[],placeKey:x=>[x.region,x.district,x.settlement].join("|"),viewPublicReviews:()=>"<reviews/>"});
assert.match(bookingViews.viewStep1(),/Наші спеціалісти/);
assert.match(bookingViews.viewStep1(),/ОБЛАСТЬ ПОШУКУ/);
assert.match(bookingViews.viewStep1(),/booking-region/);
assert.match(bookingViews.viewStep1(),/booking-location/);
assert.match(bookingViews.viewStep1(),/Тестовий майстер/);
bookingState.regionFilter="Кіровоградська";
assert.match(bookingViews.viewStep1(),/Кіровоградська область/);
assert.match(bookingViews.viewStep2(),/Оберіть масаж/);
assert.match(bookingViews.viewStep3(),/Оберіть дату та час/);
assert.match(bookingViews.viewStep4(),/Ваші контакти/);
assert.deepEqual(JSON.parse(JSON.stringify(bookingViews.allAvailablePlaces())),[bookingPlace]);
const noAreaState={...bookingState,cat:{specialists:[{id:"spec-no-area",display_name:"Майстер без географії",service_ids:[],service_options:[],places:[],credentials:[],credentials_media:[],review_preview:[],rating_count:0}]},regionFilter:"",locationFilter:""};
const noAreaViews=bookingSandbox.window.MasajBookingViews.createBookingViews({state:noAreaState,escapeHtml:value=>String(value??""),money:value=>value+" грн",formatDate:value=>value,specialistPlaces:p=>p.places||[],placeKey:x=>[x.region,x.district,x.settlement].join("|"),viewPublicReviews:()=>"<reviews/>"});
assert.match(noAreaViews.viewStep1(),/ОБЛАСТЬ ПОШУКУ/,"Region selector remains visible when specialists have no configured service areas");
assert.match(noAreaViews.viewStep1(),/Поки немає доступних областей/,"Empty service-area state explains why no regions are selectable");
assert.match(noAreaViews.viewStep1(),/Спеціалісти ще не вказали місця прийому/,"Patients are told how regions become available");
const locationSandbox = { window: {} };
vm.runInNewContext(locationModule, locationSandbox);
const location = locationSandbox.window.MasajLocation;
assert.equal(location.normPlace("  ГОЛОВАНІВСЬК  "), "голованівськ");
assert.equal(location.placeKey({region:"Кіровоградська",district:"Голованівський",settlement:"Голованівськ"}), "кіровоградська|голованівський|голованівськ");
const locationRows = location.specialistPlaces({location_settings:{base:{region:"Кіровоградська",district:"Голованівський",settlement:"Голованівськ",studio:true,visit:true},additional:[{region:"Кіровоградська",district:"Голованівський",settlement:"Побузьке",mode:"visit"}],travel:{exclude:["Голованівськ"]}}});
assert.deepEqual(JSON.parse(JSON.stringify(locationRows)), [{region:"Кіровоградська",district:"Голованівський",settlement:"Побузьке",mode:"visit"}]);
assert.ok(js.includes("window.MasajLocation"), "Main app imports the location module");
assert.ok(js.includes("window.MasajApi.createClient"), "Main app imports the API client module");
assert.ok(js.includes("window.MasajReviews.createReviews"), "Main app imports the reviews module");
const reviewState={publicReviews:[{author:"Тест",created_at:"2026-12-01T12:00:00Z",rating:4,specialist_name:"Майстер",comment:"Все добре"}],reviewPages:1,reviewPage:1,reviewTotal:1};
const reviewsSandbox={window:{}};
vm.runInNewContext(reviewsModule,reviewsSandbox);
const reviews=reviewsSandbox.window.MasajReviews.createReviews({state:reviewState,api:async()=>({reviews:[],page:2,pages:3,total:8}),escapeHtml:value=>String(value??"").replaceAll("<","&lt;")});
assert.match(reviews.viewPublicReviews(),/Відгуки/);
assert.match(reviews.viewPublicReviews(),/Все добре/);
await reviews.loadPublicReviews(2);
assert.equal(reviewState.reviewPage,2);
assert.equal(reviewState.reviewPages,3);
assert.equal(reviewState.reviewTotal,8);
const apiCalls = [];
const apiSandbox = {window:{fetch:async (url,options)=>{apiCalls.push({url,options});return {ok:true,json:async()=>({success:true})};}}};
vm.runInNewContext(apiModule, apiSandbox);
const apiRequest = apiSandbox.window.MasajApi.createClient({baseUrl:"https://example.test/api",getInitData:()=>"telegram-init"});
const apiPayload = await apiRequest("/appointments",{specialist_id:"spec-1"});
assert.equal(apiPayload.success,true);
assert.equal(apiCalls[0].url,"https://example.test/api/appointments");
assert.equal(apiCalls[0].options.method,"POST");
assert.equal(apiCalls[0].options.headers["X-Telegram-Init-Data"],"telegram-init");
assert.equal(JSON.parse(apiCalls[0].options.body).specialist_id,"spec-1");
const authSandbox={
  location:{origin:"https://masaj-pt.pages.dev",pathname:"/"},
  supabase:{
    createClient(){
      return {auth:{
        getSession:async()=>({data:{session:{access_token:"session-token"}},error:null}),
        signInWithPassword:async credentials=>({data:{user:{email:credentials.email}},error:null}),
        signUp:async credentials=>({data:{user:{email:credentials.email}},error:null}),
        resetPasswordForEmail:async()=>({error:null}),
        updateUser:async()=>({data:{user:{id:"user-1"}},error:null}),
        signOut:async()=>({error:null}),
        onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}})
      }};
    }
  }
};
vm.runInNewContext(authModule,{window:authSandbox,URLSearchParams});
const auth=authSandbox.MasajAuth;
assert.equal(await auth.getAccessToken(),"session-token","Browser auth exposes the Supabase access token for API requests");
assert.equal((await auth.signIn("USER@example.com","password")).user.email,"user@example.com","Browser sign-in normalizes email");
assert.equal((await auth.signUp("USER@example.com","password")).user.email,"user@example.com","Browser sign-up normalizes email");
await auth.resetPassword("USER@example.com");
await auth.updatePassword("new-password");
await auth.signOut();
assert.ok(authModule.includes("updateUser({password})"),"Browser auth supports setting a new password from recovery link");
assert.ok(js.includes("browser-password-recovery") && js.includes("type=recovery"),"Browser UI handles password recovery links");
assert.ok(js.includes("browser-auth-form") && js.includes("telegram-auth-form") && js.includes("auth/link"),"Browser sign-in and Telegram account linking UI are present");
assert.ok(js.includes("renderBrowserAction") && html.includes('id="browser-action"'),"Browser mode has an action control for the multi-step booking flow");
assert.ok(js.includes('data-auth-action="logout"'),"Browser mode exposes a sign-out action");
const dualAuthCalls=[];
const dualAuthSandbox={window:{fetch:async(url,options)=>{dualAuthCalls.push({url,options});return {ok:true,json:async()=>({ok:true})};}}};
vm.runInNewContext(apiModule,dualAuthSandbox);
const dualAuthApi=dualAuthSandbox.window.MasajApi.createClient({
  baseUrl:"https://example.test/api",
  getInitData:()=>"verified-telegram-init-data",
  getAccessToken:async()=>"supabase-access-token"
});
await dualAuthApi("/auth/link",{});
assert.equal(dualAuthCalls[0].options.headers["X-Telegram-Init-Data"],"verified-telegram-init-data","Account linking sends verified Telegram initData");
assert.equal(dualAuthCalls[0].options.headers.Authorization,"Bearer supabase-access-token","Account linking sends the Supabase bearer session");
const telegramOnlyCalls=[];
const telegramOnlySandbox={window:{fetch:async(url,options)=>{telegramOnlyCalls.push({url,options});return {ok:true,json:async()=>({ok:true})};}}};
vm.runInNewContext(apiModule,telegramOnlySandbox);
const telegramOnlyApi=telegramOnlySandbox.window.MasajApi.createClient({
  baseUrl:"https://example.test/api",
  getInitData:()=>"telegram-init-data",
  getAccessToken:async()=>"another-browser-session"
});
await telegramOnlyApi("/me");
assert.equal(telegramOnlyCalls[0].options.headers.Authorization,undefined,"Normal Telegram requests never inherit a different browser session");
const failingApi = {window:{fetch:async()=>({ok:false,status:403,json:async()=>({error:"Forbidden"})})}};
vm.runInNewContext(apiModule,failingApi);
const failingRequest=failingApi.window.MasajApi.createClient({baseUrl:"https://example.test/api"});
await assert.rejects(()=>failingRequest("/admin"),/Forbidden/);

assert.ok(js.includes("window.MasajPatientArea.createPatientArea"), "Main app injects patient area dependencies");
const patientSandbox={window:{},document:{querySelector:()=>null},setInterval:()=>1,clearInterval:()=>{}};
vm.runInNewContext(patientModule,patientSandbox);
const patientState={mine:[{id:"a1",service_title:"Класичний масаж",specialist_name:"Майстер",date:"2026-12-20",start_time:"10:00",status:"confirmed",can_cancel:true,chat_unread:2}],mineFilter:"planned",minePage:10,me:{user:{role:"patient"}},chatData:{appointment:{id:"a1",is_patient:true,specialist_name:"Майстер",status:"confirmed",service_title:"Класичний масаж",date:"2026-12-20",start_time:"10:00"},messages:[{mine:true,body:"Доброго дня",created_at:"2026-12-16T08:00:00Z"}]},chatDraft:""};
const patientArea=patientSandbox.window.MasajPatientArea.createPatientArea({state:patientState,api:async()=>({appointments:[]}),run:fn=>fn(),render:()=>{},say:()=>{},escapeHtml:value=>String(value??"").replaceAll("<","&lt;"),formatDate:value=>value,statusLabels:{confirmed:"Підтверджено"},fetchStaffAppointments:async()=>[]});
assert.match(patientArea.viewMine(),/Класичний масаж/);
assert.match(patientArea.viewMine(),/mine-filter-btn/);
assert.match(patientArea.viewChat(),/Чат зі спеціалістом/);
assert.match(patientArea.chatMessagesHtml(),/Доброго дня/);
assert.equal(typeof patientArea.openRescheduleRequestModal,"function");
assert.equal(typeof patientArea.startChatPolling,"function");
assert.ok(js.includes("window.MasajSpecialistArea.createSpecialistArea"), "Main app injects dependencies into specialist area module");
assert.ok(js.includes("window.MasajAdminArea.createAdminArea"), "Main app injects dependencies into admin area module");
assert.ok(js.includes("window.MasajInformationViews.createInformationViews"), "Main app injects dependencies into information views module");
assert.ok(js.includes("window.MasajEvents.bindEvents"), "Main app delegates document events to the events module");
assert.ok(js.includes("window.MasajActions.createActionDispatcher"), "Main app injects dependencies into action dispatcher");
const eventHandlers={};
const eventDoc={addEventListener:(name,handler)=>{eventHandlers[name]=handler;}};
const eventSandbox={window:{}};
vm.runInNewContext(eventsModule,eventSandbox);
const eventState={locationFilter:"",chatDraft:"",f:{name:"",phone:"+380",comment:""},mineFilter:"planned",minePage:10};
const eventCalls=[];
const eventDollar=selector=>({hidden:false,reset(){eventCalls.push("reset:"+selector)},value:""});
eventSandbox.window.MasajEvents.bindEvents({state:eventState,api:async()=>({tickets:[]}),run:fn=>{eventCalls.push("run");return fn()},render:()=>eventCalls.push("render"),act:(...args)=>eventCalls.push(["act",...args]),loadCab:()=>eventCalls.push("loadCab"),loadAdmin:()=>eventCalls.push("loadAdmin"),mask:value=>"masked:"+value,say:message=>eventCalls.push(["say",message]),$:eventDollar,documentRef:eventDoc});
assert.deepEqual(Object.keys(eventHandlers).sort(),["change","click","input","keydown","submit"]);
eventHandlers.click({target:{closest:()=>({tagName:"BUTTON",dataset:{a:"tab",v:"mine"}})}});
assert.equal(eventCalls[0][0],"act");
assert.equal(eventCalls[0][1],"tab");
eventHandlers.change({target:{id:"booking-location",value:"Кіровоградська"}});
assert.equal(eventState.locationFilter,"Кіровоградська");
assert.equal(eventCalls.at(-1),"render");
eventHandlers.input({target:{id:"chat-input",value:"Привіт"}});
assert.equal(eventState.chatDraft,"Привіт");
eventHandlers.input({target:{id:"fp",value:"0501234567"}});
assert.equal(eventState.f.phone,"masked:0501234567");
eventHandlers.submit({target:{id:"chat-form"},preventDefault(){eventCalls.push("preventDefault")}});
assert.ok(eventCalls.some(x=>Array.isArray(x)&&x[1]==="chat-send"),"Chat form is routed through the central action handler");

const infoSandbox={window:{}};
vm.runInNewContext(informationModule,infoSandbox);
const infoViews=infoSandbox.window.MasajInformationViews.createInformationViews({state:{me:{user:{role:"patient"}},supportTickets:[]},escapeHtml:value=>String(value??"").replaceAll("<","&lt;"),viewAdminSupport:()=>"<admin-support/>"});
assert.match(infoViews.viewSupport(),/Технічна підтримка/);
assert.match(infoViews.viewSupport(),/support-form/);
assert.match(infoViews.legalFooter(),/Документи та правила/);
assert.match(infoViews.viewLegal(),/Користувацька угода/);
assert.match(infoViews.viewLegal(),/Політика конфіденційності/);
assert.match(infoViews.viewLegal(),/Авторські права та інтелектуальна власність/);
assert.match(infoViews.viewLegal(),/legal-back/);
const specialistSandbox={window:{},document:{querySelector:()=>null}};
vm.runInNewContext(specialistModule,specialistSandbox);
const specialistState={me:{user:{role:"specialist"}},ct:"req",reqs:[],staffFilter:"planned",staffPage:10};
const specialistArea=specialistSandbox.window.MasajSpecialistArea.createSpecialistArea({state:specialistState,api:async()=>({appointments:[]}),run:fn=>fn(),escapeHtml:value=>String(value??""),formatDate:value=>value,statusLabels:{},money:value=>value+" грн",rescheduleControls:()=>""});
assert.match(specialistArea.viewCab(),/Заявки/);
assert.match(specialistArea.viewCab(),/staff-filter/);
assert.equal(specialistArea.spId(),"");
assert.equal((await specialistArea.fetchStaffAppointments()).length,0);
assert.equal(typeof specialistArea.loadCab,"function");
const adminSandbox={window:{}};
vm.runInNewContext(adminModule,adminSandbox);
const adminState={me:{user:{role:"admin"}},at:"overview",admin:{specialists:[],services:[],users:[]},adminSupport:[],supportFilter:"all"};
const adminArea=adminSandbox.window.MasajAdminArea.createAdminArea({state:adminState,api:async()=>({specialists:[],services:[],users:[],logs:[],reviews:[],tickets:[],appointments:[]}),run:fn=>fn(),escapeHtml:value=>String(value??"").replaceAll("<","&lt;"),formatDate:value=>value,money:value=>value+" грн",statusLabels:{},rescheduleControls:()=>""});
assert.equal(adminArea.isAdmin(),true);
assert.match(adminArea.viewAdmin(),/Адміністрування/);
assert.match(adminArea.adminTabs(),/РОЗДІЛ АДМІНІСТРУВАННЯ/);
assert.equal(typeof adminArea.loadAdmin,"function");
assert.equal(typeof specialistArea.rejectModal,"function");
assert.match(html, /telegram-web-app\.js/);
assert.doesNotMatch(html, /<style[\s>]/i, "CSS must live in css/styles.css");
assert.doesNotMatch(html, /<script>\s*[\s\S]*?<\/script>/i, "App JS must live in js/app.js");
assert.ok(js.includes("functions/v1/api"), "API endpoint is configured");
for (const route of ["/me", "/catalog", "/days", "/slots", "/appointments", "/staff/schedule"]) {
  assert.ok((js + actionsModule).includes(route), `Expected API flow: ${route}`);
}
assert.ok(apiSource.includes('case "POST /admin/specialist/delete"') && apiSource.includes('case "POST /admin/specialist/archive"') && apiSource.includes('is_archived:archived'), "Admin can archive and permanently purge specialists");
assert.ok(apiSource.includes('sb.rpc("admin_purge_specialist"') && apiSource.includes('specialist-assets").remove([...storagePaths])'), "Permanent specialist purge removes all specialist-linked database records and uploaded media");
assert.ok(adminActionsModule.includes("S.cat=await api('/catalog')") && adminActionsModule.includes("S.staffCalendar=null") && adminActionsModule.includes("S.reqs=null"), "Permanent specialist deletion refreshes the catalog and clears stale appointment/calendar caches");
assert.ok(adminActionsModule.includes("УВАГА! Видалити") && adminActionsModule.includes("всі його записи, чати й повідомлення, відгуки, графіки"), "Permanent deletion from archive warns about the full destructive scope");
assert.ok(adminActionsModule.includes('const confirmAction=') && adminActionsModule.includes('typeof tg.showConfirm==="function"') && adminActionsModule.includes('root.confirm(message)'), "Admin confirmations fall back safely when Telegram WebApp confirmation is unavailable");
assert.ok(adminActionsModule.includes('tg["showConfirm"](message,callback)'), "Telegram confirmation uses the native WebApp API without recursive dispatch");
assert.ok(adminActionsModule.includes("Обліковий запис Telegram залишиться як акаунт пацієнта"), "Permanent specialist purge preserves the linked Telegram account as a patient");
assert.ok(apiSource.includes('case "POST /admin/review/delete"') && apiSource.includes('.from("specialist_reviews").delete().eq("id",id)'), "Admin can permanently delete an individual review");
assert.ok(adminModule.includes("['archive','Архів спеціалістів']") && adminModule.includes("S.at==='specialists'||S.at==='archive'") && adminModule.includes('data-a="delete-spec"') && adminModule.includes('data-a="restore-spec"') && adminModule.includes('data-a="new-spec"'), "Admin has a dedicated archive drawer tab with restore and permanent delete controls");
assert.ok(adminModule.includes('data-a="review-delete"') && actionsModule.includes("api('/admin/review/delete'"), "Admin review panel supports permanent deletion");
assert.ok(actionsModule.includes("api('/admin/specialist/archive'") && actionsModule.includes("S.at==='archive'") && actionsModule.includes("Перемістити спеціаліста"), "Delete action moves specialists to the archive and permanent deletion is available only inside it");
assert.ok(adminModule.includes("function viewAdmin()"), "Admin panel view is present");
assert.ok(js.includes("admin:[['admin'") && navigationActionsModule.includes("admin:['admin']"), "Admin navigation is role-gated");
for (const route of ["/admin/overview", "/admin/specialist", "/admin/service", "/admin/role", "/admin/audit"]) {
  assert.ok((route==="/admin/audit"?adminModule:actionsModule).includes(route), `Expected admin API flow: ${route}`);
}
assert.ok(css.includes(".admin-tabs"), "Admin panel styles are present");
assert.ok(css.includes(".hero"), "Booking UI styles are present");
assert.ok(css.includes("prefers-reduced-motion"), "Reduced-motion support is present");

assert.ok(apiSource.includes('if (own?.id === specialistId) return true;'), "Partner specialists retain appointment actions for their own linked specialist profile");
assert.ok(apiSource.includes('user.role === "partner" && partnerAllowedIds.includes(r.specialist_id)'), "Partner owners and managers can request rescheduling for appointments in their own or managed team");
assert.equal((apiSource.match(/managerAccess = user\.role === "admin" \|\| \(user\.role === "partner"/g) || []).length, 2, "Partner owners and managers can load slots and submit reschedule requests only for appointments they manage");
assert.ok(apiSource.includes('const specialistAccess = ["specialist", "partner"].includes(user.role) && L.specialist?.user_id === user.id;'), "Partner specialists can manage their own appointment reschedule flow");

console.log("Structure checks passed.");

assert.ok(css.includes("max-width:1100px"), "Responsive layout rules: centered max width");
assert.ok(css.includes("@media(min-width:700px)"), "Responsive layout rules: desktop breakpoint");
assert.ok(css.includes("@media(max-width:390px)"), "Responsive layout rules: small-phone breakpoint");
assert.ok(css.includes("overflow-x:hidden"), "Responsive layout rules: prevent horizontal page overflow");


const migration = await readFile(new URL("../supabase/migrations/20261214161757_specialist_flexible_services_and_schedule.sql", import.meta.url), "utf8");
for (const route of ["/staff/services", "/staff/service/update", "/staff/service/delete", "/staff/schedule"]) {
  assert.ok(apiSource.includes(route), `Expected specialist management route: ${route}`);
}
assert.ok(apiSource.includes("work_schedule_intervals"), "Flexible weekly schedule storage is used");
assert.ok(apiSource.includes("custom_duration_minutes"), "Per-specialist duration overrides are supported");
assert.ok(apiSource.includes("custom_price"), "Per-specialist price overrides are supported");
assert.ok(specialistModule.includes("function viewCab()") && specialistModule.includes("service-create"), "Specialist self-service UI is present");
assert.ok(adminModule.includes('data-a="edit-spec"') && adminModule.includes('Редагувати профіль'), "Admin specialists list has an explicit profile editing button");
assert.ok(adminModule.includes("Редагувати профіль спеціаліста") && adminModule.includes('data-a="save-spec"'), "Admin profile editor form is clearly labeled and saveable");

assert.ok(adminModule.includes("if(S.at==='services'){") && adminModule.includes("catalog-specialist-list"), "Global service catalog loads and displays specialist assignment statuses");
assert.ok(adminModule.includes("catalog-manage-assignments") && adminModule.includes("Керувати призначеннями"), "Global catalog links directly to assignment management");

assert.ok(specialistModule.includes('data-a="service-edit"') && specialistModule.includes('service-edit-save'), "Specialists can open and save service editing");
assert.ok(specialistModule.includes("se-equipment-enabled") && specialistModule.includes("se-equipment-fee") && specialistModule.includes("se-equipment-title"), "Service editing includes optional inventory settings");
assert.ok(apiSource.includes('case "POST /staff/service/update"') && apiSource.includes('patch.equipment_fee=fee'), "Specialist service update API persists inventory settings");

assert.ok(specialistModule.includes('ss-equipment-enabled') && specialistModule.includes('ss-equipment-fields'), "Specialist can optionally enable and configure inventory when creating a service");
assert.ok(apiSource.includes('equipment_fee:equipmentFee,equipment_fee_title:equipmentTitle'), "Optional inventory fee is saved on the specialist service assignment");
assert.ok(adminModule.includes('admin-service-unassigned') && css.includes('.admin-service-unassigned') && css.includes('.service-row-head'), "Admin unassigned service cards use a full-width stacked layout");

assert.ok(specialistModule.includes("sched-add") && specialistModule.includes("sched-del"), "Multiple schedule intervals can be edited");
assert.ok(apiSource.includes("affected_active_appointments") && apiSource.includes("Existing bookings are never cancelled when the weekly schedule changes"), "Weekly schedule changes preserve existing bookings and report affected appointments");
assert.ok(apiSource.includes("countAppointmentsOutsideWeeklySchedule") && scheduleGuardsSource.includes("intervalsByDay.get(weekday)") && scheduleGuardsSource.includes("appointment.start_time") && scheduleGuardsSource.includes("appointment.end_time"), "Weekly schedule checks whether each future booking still fits the new working intervals");
assert.ok(specialistActionsModule.includes("Вони НЕ скасовані") && specialistActionsModule.includes("узгодь перенесення або скасування"), "Specialists are clearly instructed to handle affected bookings manually");
assert.ok(specialistActionsModule.includes("result.affected_active_appointments") && specialistActionsModule.includes("r.existing_active_appointments"), "Weekly and special-date schedule changes warn about existing appointments");
assert.ok(css.includes(".schedule-day") && css.includes(".service-row"), "Specialist settings are styled");
assert.ok(migration.includes("create table if not exists public.work_schedule_intervals"), "Schedule migration is tracked");
assert.ok(migration.includes("add column if not exists is_active"), "Per-specialist service availability is tracked");

const snapshots = await readFile(new URL("../supabase/migrations/20261214162258_appointment_service_snapshots.sql", import.meta.url), "utf8");
assert.ok(apiSource.includes("service_price_snapshot"), "Appointments preserve specialist-specific prices");
assert.ok(apiSource.includes("service_duration_snapshot"), "Appointments preserve booked service duration");
assert.ok(snapshots.includes("service_title_snapshot"), "Appointment snapshot migration is tracked");

const adminApi = await readFile(new URL("../supabase/functions/api/index.ts", import.meta.url), "utf8");
assert.ok(adminApi.includes("/admin/specialist-services"), "Admin can inspect a specialist service list");
assert.ok(adminApi.includes("/admin/specialist-service/update"), "Admin can assign and configure a specialist service");
assert.ok(adminApi.includes("/admin/specialist-service/delete"), "Admin can remove a service from one specialist");
assert.ok(adminModule.includes("viewAdminAppointments") && actionsModule.includes("admin-ok"), "Admin can manage appointments across specialists");
assert.ok(adminModule.includes("viewAdminSpecialistServices") && actionsModule.includes("admin-service-toggle"), "Admin can manage specialist-specific services");

assert.ok(adminModule.includes("viewAdminSchedule") && actionsModule.includes("admin-sched-save"), "Admin can edit specialist-specific schedules");
assert.ok(adminModule.includes("admin-schedule-specialist") && adminModule.includes("admin-sched-off"), "Admin can select a specialist and manage special dates");
assert.ok(apiSource.includes('case "GET /staff/schedule"') && apiSource.includes('need(user, [...STAFF, "partner"])') && apiSource.includes('const STAFF = ["specialist", "admin"]') && apiSource.includes("canManagePartnerSpecialist"), "Specialist and approved salon manager schedule API access is scoped to owned or consent-linked specialists");

assert.ok(bookingViewsModule.includes("function viewStep1()") && bookingViewsModule.includes("specialist-carousel"), "Booking starts with a swipeable specialist carousel");
assert.ok(bookingViewsModule.includes("function viewStep2()") && bookingViewsModule.includes("service-choice"), "Massage selection follows specialist selection");
assert.ok(bookingViewsModule.includes("function viewStep3()") && bookingViewsModule.includes("calendar-panel") && bookingViewsModule.includes("calendar-day"), "Booking uses the interactive availability calendar");
assert.ok(actionsModule.includes("credentials") && apiSource.includes("credentials"), "Optional specialist certificates and diplomas are supported");

assert.ok(bookingViewsModule.includes('specialist-massages') && bookingViewsModule.includes('specialist-massage-tag') && bookingViewsModule.includes('p.service_options'), 'Specialist cards display their own active massage services');

assert.ok(apiSource.includes('GET /chat') && apiSource.includes('POST /chat/send'), "Appointment chat API supports reading and sending messages");
assert.ok(apiSource.includes('case "POST /chat/delete"') && apiSource.includes('const ownsAsPatient = L.a.patient_user_id === user.id && ["patient","partner","specialist","admin"].includes(user.role);') && apiSource.includes('const ownsAsSpecialist = L.specialist?.user_id === user.id && ["specialist","partner","admin"].includes(user.role);') && apiSource.includes('const managesPartnerTeam = user.role === "partner" && await canManagePartnerAppointment(user, L.a);') && apiSource.includes("if (!ownsAsPatient && !ownsAsSpecialist && !managesPartnerTeam)"), "Admin can delete rejected chat only when acting as the appointment owner");
assert.ok(apiSource.includes('chatAppointment') && apiSource.includes('appointment_messages') && apiSource.includes('unreadChatCounts'), "Appointment chat is private to booking participants and tracks unread messages");
const chatReadApi = apiSource.slice(apiSource.indexOf('case "GET /chat":'), apiSource.indexOf('case "POST /chat/delete":'));
const chatSendApi = apiSource.slice(apiSource.indexOf('case "POST /chat/send":'), apiSource.indexOf('case "GET /appointments/mine":'));
assert.ok(chatReadApi.includes('u.role === "partner" ? "Представник салону"') && chatReadApi.includes('u.role === "admin" ? "Адміністратор"'), "Chat history labels partner and admin senders correctly when their names are unavailable");
assert.ok(chatSendApi.includes('user.role === "partner" ? "Представник салону"'), "A salon manager's own chat message is not mislabeled as a specialist message");

assert.ok(patientModule.includes("function viewChat()") && actionsModule.includes("chat-open") && actionsModule.includes("chat-send"), "Patients and specialists can open and use the appointment chat");
assert.ok(patientModule.includes("Чат зі спеціалістом") && patientModule.includes("Чат із пацієнтом") && patientModule.includes("startChatPolling"), "Chat is available in both patient and specialist booking views with live refresh");


assert.ok(apiSource.includes('case "GET /staff/profile"') && apiSource.includes('case "POST /staff/profile/upload"'), "Specialists can edit their own profiles and upload a photo");
assert.ok(apiSource.includes('case "POST /staff/profile/media-delete"') && apiSource.includes("credentials_media"), "Specialists can manage certificate and diploma files");
assert.ok(specialistModule.includes("profile-photo-file") && specialistModule.includes("profile-certificate-files") && specialistModule.includes("profile-save"), "Specialist cabinet includes profile editor and uploads");
assert.ok(css.includes(".specialist-profile-editor") && css.includes(".profile-document-row"), "Specialist profile editor and document list are styled");
assert.ok(css.includes(".patient-own-profile:before") && css.includes(".patient-profile-stat") && css.includes("--profile-jade"), "Patient profile uses the refreshed layered profile card and accent system");
assert.ok(css.includes(".partner-page>header") && css.includes(".partner-application-cta") && css.includes(".partner-profile-edit"), "Partner cabinet sections and application actions use the refreshed visual system");
assert.ok(css.includes(".specialist-location-editor") && css.includes(".profile-photo-editor") && css.includes(".btn.primary"), "Specialist profile editor, photo panel, and primary actions have dedicated responsive styling");
assert.ok(css.includes("@media(max-width:560px)") && css.includes("prefers-reduced-motion:reduce"), "Profile refresh includes mobile layouts and reduced-motion support");


const patientApi = apiSource;
for (const route of [
  'case "POST /appointments"',
  'case "POST /appointments/reschedule"',
  'case "POST /appointments/cancel"',
  'case "GET /appointments/mine"',
  'case "POST /chat/send"',
  'case "POST /reviews"',
]) {
  assert.ok(patientApi.includes(route), `Patient flow route is present: ${route}`);
}
assert.ok(!patientApi.includes("MAX_PER_DAY") && !patientApi.includes("Ліміт: не більше"), "There is no daily five-appointment request limit");
assert.ok(apiSource.includes('eq("is_archived", false)') && apiSource.includes("visibleSpecialistIds.has(r.specialist_id)"), "Patient appointment list excludes archived specialists while preserving stored history");
assert.ok(!patientApi.includes("const since = new Date(Date.now() - 86400000)"), "Appointment creation does not count requests over the last 24 hours");
assert.ok(patientApi.includes('can_request_reschedule:'), "Reschedule request eligibility is calculated server-side");
assert.ok(patientApi.includes('notification_type: "salon_appointment_new"') && patientApi.includes('member_role", ["owner", "manager"]') && patientApi.includes('dedupe_key: "salon-appointment-new:"'), "Salon owners and active managers receive deduplicated notifications for new salon bookings");
assert.ok(patientApi.includes('recipients.delete(user.id)') && patientApi.includes('recipients.delete(String(L.specialistUser.id))'), "Salon booking notifications do not duplicate the patient or assigned specialist notification");

assert.ok(patientApi.includes('can_request_reschedule: r.patient_user_id === user.id && ["pending", "confirmed"].includes(r.status) && minutesUntil(r.appointment_date, r.start_time) > CANCEL_MIN_HOURS * 60'), "Appointment owners may initiate rescheduling only when strictly more than two hours remain");
assert.ok(patientApi.includes('r.patient_user_id !== user.id || minutesUntil(r.appointment_date, r.start_time) > CANCEL_MIN_HOURS * 60'), "Admin and moderator owners obey the strict cutoff; managers may propose for other users");
assert.ok(patientApi.includes('if (patientAccess && minutesUntil(L.a.appointment_date, L.a.start_time) <= CANCEL_MIN_HOURS * 60)'), "Patients are restricted at exactly two hours and any time later");
assert.ok((patientApi.match(/const patientAccess = user\.role !== "specialist" && (?:!\["admin", "moderator"\]\.includes\(user\.role\) && )?(?:L\.a|row)\.patient_user_id === user\.id;/g)||[]).length >= 3, "Appointment owners can respond as the patient participant while managers use manager authorization");
assert.ok(patientModule.includes("staffCanPropose=role==='specialist'||(['admin','moderator'].includes(role)&&a.can_request_reschedule===true)") && patientModule.includes("більше ніж 2 години") && patientModule.includes("rescheduleControls(a)"), "Specialists and administrators can propose at any time; patients need strictly more than two hours");
assert.ok(!patientApi.includes('Час для погодження перенесення минув'), "Recipients can respond to a specialist proposal at any time");
assert.ok(patientApi.includes('appointment_reschedule_requested_by_') && patientApi.includes('appointment_reschedule_accepted'), "Appointment rescheduling requires a request and approval");
assert.ok(patientApi.includes('accept_appointment_reschedule_request') && patientApi.includes('reschedule_status'), "Reschedule acceptance is atomic and tracked");
assert.ok(patientApi.includes('GET /appointments/reschedule-slots') && patientApi.includes('POST /appointments/reschedule-request/respond'), "Reschedule requests use live free slots and explicit responses");
assert.ok(patientModule.includes('reschedule-propose') && patientModule.includes('reschedule-respond') && patientModule.includes('Очікуємо відповідь іншої сторони'), "Patient and specialist use mutual approval UI");
assert.ok(patientModule.includes("filtered.slice(0,S.minePage||10)") && patientModule.includes('data-a="mine-more"') && patientModule.includes("S.mineHasMore") && patientModule.includes("S.mineNextOffset"), "Filtered appointment history renders incrementally and tracks server-side pages");
assert.ok(patientModule.includes("mine-filters") && patientModule.includes("mine-filter-btn") && patientModule.includes("Заплановані") && patientModule.includes("Завершені") && patientModule.includes("Відхилені") && patientModule.includes("Перенесені") && patientModule.includes("filtered.slice(0,S.minePage||10)"), "Appointment history has visible category buttons and incremental rendering");
assert.ok(specialistModule.includes("staff-filter") && specialistModule.includes("staff-more") && specialistModule.includes("S.staffFilter==='planned'") && specialistModule.includes("S.staffPage||10"), "Specialist appointment inbox has matching category filters and incremental rendering");
assert.ok(apiSource.includes('select("id,status,rejection_reason,chat_closed_at,appointment_date,start_time,service_id,specialist_id,service_title_snapshot,service_price_snapshot,comment,reschedule_status,reschedule_requested_by,reschedule_proposed_date,reschedule_proposed_start_time,reschedule_recipient_user_id")'), "Appointment history API returns only fields needed by the patient view");
assert.ok(apiSource.includes('Number.parseInt(q.get("offset") ?? "0", 10)') && apiSource.includes(".range(offset, offset + 49)") && apiSource.includes("has_more: (data ?? []).length === 50") && apiSource.includes("next_offset: offset + (data ?? []).length"), "Patient appointment history can page beyond the first 50 rows without skipping archived-specialist offsets");
const rescheduleMigration = await readFile(new URL("../supabase/migrations/20261214213131_appointment_reschedule_requests.sql", import.meta.url), "utf8");
assert.ok(rescheduleMigration.includes("accept_appointment_reschedule_request") && rescheduleMigration.includes("reschedule_recipient_user_id"), "Mutual rescheduling migration and atomic approval function are tracked");
assert.ok(apiSource.includes('case "POST /staff/decide"'), "Specialist request decision endpoint is present");
assert.ok(apiSource.includes('case "GET /staff/appointments"'), "Specialist appointment inbox endpoint is present");
assert.ok(apiSource.includes('user.role === "admin" && q.get("specialist_id")') && apiSource.includes('qb = qb.eq("specialist_id", sid);'), "Admin appointment calendar can be restricted to the selected specialist");
assert.ok(specialistModule.includes("encodeURIComponent(spId())") && specialistModule.includes("staffCalendar"), "Admin calendar requests appointments for the selected specialist");
assert.ok(specialistModule.includes("api('/staff/schedule'+suffix)") && specialistModule.includes("weeklyDays") && specialistModule.includes("isWorking(k)") && specialistModule.includes("has-bookings"), "Specialist calendar highlights weekly working days and marks dates with appointments");
assert.ok(css.includes(".staff-calendar-panel .calendar-day.working:not(.selected)") && css.includes(".staff-calendar-panel .calendar-day.working.has-bookings:not(.selected) i"), "Working days are white and appointment dots remain visible in specialist calendar");
assert.ok(specialistModule.includes("past=k<todayKey") && specialistModule.includes("working=!past&&isWorking(k)") && css.includes(".staff-calendar-panel .calendar-day.past"), "Past days are not highlighted as working days in specialist calendar");
assert.ok(bookingViewsModule.includes("past=k<todayKey") && bookingViewsModule.includes("!past&&S.days.includes(k)") && navigationActionsModule.includes("Минулі дати недоступні для запису"), "Past dates are disabled in patient booking UI and guarded on selection");
assert.ok(apiSource.includes("if (date < now.date || date > addDays(now.date, MAX_DAYS)) return [];"), "API never returns bookable slots for past dates");
assert.ok(apiSource.includes('case "POST /staff/schedule"'), "Specialist schedule update endpoint is present");
assert.ok(apiSource.includes("for (const result of [w, o, ob]) if (result.error) throw dbError(result.error)") && apiSource.includes("if (overrideDeleteError) throw dbError(overrideDeleteError)") && apiSource.includes("if (intervalDeleteError) throw dbError(intervalDeleteError)") && apiSource.includes("if (appointmentCountError) throw dbError(appointmentCountError)"), "Schedule reads, override deletion and affected-appointment counts surface database errors instead of silently reporting success");
assert.ok(apiSource.includes('case "POST /staff/profile/upload/sign"'), "Specialist direct upload signing endpoint is present");
assert.ok(apiSource.includes('case "POST /staff/profile/upload/complete"'), "Specialist direct upload finalization endpoint is present");
assert.ok(eventsModule.includes("window.tus.Upload") && eventsModule.includes("upload/resumable"), "Profile media uses resumable direct Storage uploads");
assert.ok(!js.includes("file_base64:base64"), "Profile media no longer sends Base64 through the API");
for (const route of [
  'case "GET /admin/overview"',
  'case "GET /admin/analytics"',
  'case "GET /admin/audit"',
  'case "POST /admin/role"',
  'case "POST /admin/specialist"',
]) {
  assert.ok(apiSource.includes(route), `Admin flow route is present: ${route}`);
}
assert.ok(apiSource.includes('need(user, ["admin"])'), "Sensitive admin routes are role-gated");
assert.ok(apiSource.includes('const STAFF = ["specialist", "admin"]') && !apiSource.includes('["admin", "moderator"].includes(user.role)'), "Moderator is excluded from specialist management and appointment-manager routes");
assert.ok(apiSource.includes('case "GET /admin/support": {\n      need(user, ["admin", "moderator"]);') && apiSource.includes('case "POST /admin/support/reply": {\n      need(user, ["admin", "moderator"]);'), "Moderator retains only support queue and reply permissions");
assert.ok(apiShared.includes('if (actor.role === "admin") return true;') && !apiShared.includes('actor.role === "moderator"'), "Moderator cannot manage appointments through shared API helper");

assert.ok(js.includes("partner:[['book'") && navigationActionsModule.includes("book:['patient','partner','specialist','admin']") && navigationActionsModule.includes("mine:['patient','partner','specialist','admin']") && navigationActionsModule.includes("profile:['patient','partner']"), "Partners retain booking and appointment history navigation");
assert.ok(js.includes("const isStaff=()=>S.me&&(['specialist','admin'].includes(S.me.user.role)||(S.me.user.role==='partner'&&((S.partnerTeamSpecialists||[]).length>0||!!S.me.specialist_id)))") && partnerModule.includes("['owner','manager'].includes(salonProfiles[index].member_role)||link.specialist.user_id===S.me?.user?.id") && informationModule.includes("S.me?.user?.role==='moderator'"), "Salon owners/managers can manage their own team's specialists; a partner-specialist retains their own profile; ordinary members do not inherit team access");
assert.ok(js.includes("else if(['partner','specialist'].includes(me.user.role)){await partnerArea.load();}"), "Partner and specialist memberships load before first render so team invitations and linked specialist profiles are available");
assert.ok(apiSource.includes('if (!["specialist", "partner"].includes(user.role)) return { invitations: [] };') && apiSource.includes('need(user, ["specialist", "partner"]);') && apiSource.includes('const sp = [...STAFF, "partner"].includes(user.role) ? await mySpecialist(user) : null;'), "Partner-specialists can view/respond to team invitations and retain their own specialist ID after role promotion");
assert.ok(apiSource.includes('if (user.role === "partner" && !sp) return { by_status: {}, overdue_pending: 0, total: 0, earnings: 0, share_earnings: false, colleagues: [] };') && apiSource.includes('qb = qb.eq("specialist_id", sp.id);'), "Partner specialist statistics show only their own earnings and do not expose a salon team's earnings as personal income");
assert.ok(apiSource.includes('const specialistAccess = ["specialist", "partner"].includes(user.role) && L.specialist?.user_id === user.id;') && apiSource.includes('const own = ["specialist", "partner"].includes(user.role) ? await mySpecialist(user) : null;') && apiSource.includes('if (own?.id === requestedId) return own.id;') && apiShared.includes('if (["specialist", "partner"].includes(actor.role)) return L.specialist?.user_id === actor.id;'), "A partner who is also a specialist retains access to their own appointments, chat, services and schedule without inheriting other specialists' access");
assert.ok(apiSource.includes('case "GET /staff/profile": {\n      need(user, ["specialist", "partner"]);') && apiSource.includes('case "POST /staff/profile": {\n      need(user, ["specialist", "partner"]);') && apiSource.includes('const sp = ["specialist", "partner"].includes(user.role) ? await mySpecialist(user) : null;') && navigationActionsModule.includes("role==='partner'&&(S.partnerTeamSpecialists||[]).length?['req','cal','sch','services',...(S.me?.specialist_id?['profile','stats']:[])]:S.me?.specialist_id?['req','cal','sch','services','profile','stats']:[]"), "A partner-specialist can edit their own specialist profile and view statistics; team managers without a personal specialist profile do not receive personal-profile tabs");

console.log("Patient, specialist, admin, rescheduling, and resumable-upload regression checks passed.");

const reminderMigration = await readFile(new URL("../supabase/migrations/20261214212002_appointment_reminder_schedule.sql", import.meta.url), "utf8");
const reminderSecurity = await readFile(new URL("../supabase/migrations/20261214212030_secure_reminder_cron_verification.sql", import.meta.url), "utf8");
assert.ok(apiSource.includes("runScheduledReminders") && apiSource.includes("/internal/reminders"), "Scheduled reminder endpoint is present");
assert.ok(apiSource.includes("reminder_24h_sent_at") && apiSource.includes("reminder_2h_sent_at"), "24-hour and 2-hour reminder deduplication is present");
assert.ok(reminderMigration.includes("masaj-appointment-reminders") && reminderMigration.includes("*/5 * * * *"), "Appointment reminder cron schedule is tracked");
assert.ok(reminderSecurity.includes("security definer") && reminderSecurity.includes("service_role"), "Reminder cron authorization is restricted to service role");
console.log("Reminder scheduling regression checks passed.");

const bookingBufferMigration = await readFile(new URL("../supabase/migrations/20261214220259_enforce_ten_minute_booking_buffer.sql", import.meta.url), "utf8");
assert.ok(bookingBufferMigration.includes("end_time + interval '10 minutes'") && bookingBufferMigration.includes("appointments_no_overlap_excl"), "Database constraint enforces the 10-minute booking buffer against concurrent requests");

const dedupeMigration = await readFile(new URL("../supabase/migrations/20261214220147_deduplicate_appointment_overlap_and_index_foreign_keys.sql", import.meta.url), "utf8");
assert.ok(dedupeMigration.includes("DROP CONSTRAINT IF EXISTS appointments_no_overlap") && dedupeMigration.includes("idx_support_tickets_replied_by"), "Database migration removes duplicate overlap protection and adds missing foreign-key indexes");

const telegramBot = await readFile(new URL("../supabase/functions/telegram-bot/index.ts", import.meta.url), "utf8");
const telegramBotShared = await readFile(new URL("../supabase/functions/telegram-bot/shared.ts", import.meta.url), "utf8");
assert.ok(telegramBotShared.includes('if (actor.role === "admin") return true;') && !telegramBotShared.includes('actor.role === "moderator"'), "Moderator cannot manage appointments through Telegram bot helper");
assert.ok(telegramBot.includes("TELEGRAM_WEBHOOK_SECRET") && telegramBot.includes("x-telegram-bot-api-secret-token"), "Telegram webhook validates its secret token");
assert.ok(telegramBotShared.includes("ensureUser") && telegramBotShared.includes("canManage"), "Telegram bot authorization helpers are tracked in the repository");
const rateLimitMigration = await readFile(new URL("../supabase/migrations/20261216102946_api_rate_limits_and_antispam.sql", import.meta.url), "utf8");
assert.ok(rateLimitMigration.includes("public.api_rate_limits") && rateLimitMigration.toLowerCase().includes("enable row level security"), "Rate-limit storage is protected by RLS");
assert.ok(rateLimitMigration.includes("SECURITY INVOKER") && rateLimitMigration.includes("GRANT EXECUTE ON FUNCTION public.consume_api_rate_limit") && rateLimitMigration.includes("TO service_role"), "Rate-limit RPC runs with caller privileges and is restricted to service role");
assert.ok(apiSource.includes("consume_api_rate_limit") && apiSource.includes("enforceApiRateLimits") && apiSource.includes('"Retry-After"'), "API enforces database-backed rate limits and returns Retry-After");
assert.ok(apiSource.includes("verifyBrowserSessionWithClient") && apiSource.includes("verifyConfirmedAuthUserWithClient"), "API delegates browser identity verification to the isolated auth module");
assert.ok(browserAuthSource.includes('eq("auth_user_id", authUser.id)') && browserAuthSource.includes("email_confirmed_at"), "Browser identity requires a confirmed email and an existing linked profile");
assert.ok(apiSource.includes('path === "/auth/link"') && apiSource.includes("verifyInitData(rawTelegram)") && apiSource.includes("verifyConfirmedAuthUser"), "Account linking requires both a verified Telegram session and confirmed email session");
assert.ok(browserAuthSource.includes("alreadyLinked.id !== telegramProfile.id") && apiSource.includes('browser_account_linked'), "Account linking rejects identity conflicts in the auth helper and records an audit event");
assert.ok(authModule.includes("SUPABASE_PUBLISHABLE_KEY") && authModule.includes("signInWithPassword") && authModule.includes("signUp") && authModule.includes("resetPasswordForEmail"), "Browser auth client provides email sign-in, sign-up, and password reset");
assert.ok(js.includes("getAccessToken:()=>window.MasajAuth.getAccessToken()"), "Main API client can attach the browser session");
for (const limit of ['"/appointments": { bucket: "appointments", limit: 5, seconds: 600 }','"/chat/send": { bucket: "chat-send", limit: 20, seconds: 60 }','"/support/tickets": { bucket: "support-create", limit: 3, seconds: 3600 }']) {
  assert.ok(apiSource.includes(limit), `API has a dedicated anti-spam rule: ${limit}`);
}
assert.ok(telegramBot.includes("consume_api_rate_limit") && telegramBot.includes("p_limit: 60") && telegramBot.includes("Telegram bot update rate limited"), "Telegram bot webhook rate-limits each sender");
for (const [name, source] of [["API", apiShared], ["Telegram bot", telegramBotShared]]) {
  assert.ok(source.includes("TELEGRAM_MAX_ATTEMPTS = 3"), `${name} retries Telegram delivery up to three attempts`);
  assert.ok(source.includes("retry_after") && source.includes("r.status >= 500"), `${name} respects Telegram rate limits and retries server errors`);
  assert.ok(source.includes("telegram network retry") && source.includes("telegram delivery failed"), `${name} logs transient retries and final delivery failures`);
}
console.log("Database concurrency and Telegram bot source regression checks passed.");
const supportTicketsMigration = await readFile(new URL("../supabase/migrations/20261214201048_create_support_tickets_center.sql", import.meta.url), "utf8");
assert.ok(supportTicketsMigration.includes("create table if not exists public.support_tickets"), "Recovered support ticket migration is tracked");
assert.ok(supportTicketsMigration.includes("support_tickets_user_created") && supportTicketsMigration.includes("enable row level security"), "Support ticket indexes and RLS are tracked");
const selfServiceMigration = await readFile(new URL("../supabase/migrations/20261215114537_specialist_self_service_profiles.sql", import.meta.url), "utf8");
const lifecycleMigration = await readFile(new URL("../supabase/migrations/20261215114538_appointment_lifecycle_and_earnings_privacy.sql", import.meta.url), "utf8");
const chatCleanupMigration = await readFile(new URL("../supabase/migrations/20261215114541_chat_retention_cleanup_every_minute.sql", import.meta.url), "utf8");
const chatRetentionOriginal = await readFile(new URL("../supabase/migrations/20261214195526_add_optional_chat_closure_and_retention.sql", import.meta.url), "utf8");
assert.ok(selfServiceMigration.includes("credentials_media") && selfServiceMigration.includes("52428800"), "Specialist document storage migration is tracked at the 50 MB limit");
assert.ok(lifecycleMigration.includes("share_earnings") && lifecycleMigration.includes("masaj-complete-expired-appointments"), "Appointment lifecycle and earnings privacy migration is tracked");
assert.ok(chatRetentionOriginal.includes("'0 * * * *'") && chatCleanupMigration.includes("'* * * * *'"), "Original hourly chat cleanup and later per-minute schedule change are both tracked");
const atomicOverrideMigration = await readFile(new URL("../supabase/migrations/20261215114535_atomic_schedule_override.sql", import.meta.url), "utf8");
assert.ok(apiSource.includes('sb.rpc("set_schedule_override"'), "Special date overrides use the atomic database function");
assert.ok(atomicOverrideMigration.includes("set_schedule_override") && atomicOverrideMigration.includes("security definer"), "Atomic schedule override function is tracked");
assert.ok(apiSource.includes('author:"Клієнт"') && !apiSource.includes('users.get(r.patient_user_id)'), "Public reviews do not expose patient names or usernames");


const serviceEditorMigration = await readFile(new URL("../supabase/migrations/20261215114542_specialist_service_editor_and_first_visit_equipment_fee.sql", import.meta.url), "utf8");
assert.ok(serviceEditorMigration.includes("custom_title") && serviceEditorMigration.includes("custom_description") && serviceEditorMigration.includes("equipment_fee"), "Specialist services support independent title, description, and equipment fee");
assert.ok(serviceEditorMigration.includes("patient_service_equipment_charges") && serviceEditorMigration.includes("create_appointment_with_equipment_fee"), "First-visit equipment fee is recorded once per patient, specialist, and service");
assert.ok(apiSource.includes('sb.rpc("create_appointment_with_equipment_fee"') && apiSource.includes("patch.custom_title"), "Booking and specialist service API use the new service fields");
const frontendSource = adminModule + js + eventsModule + actionsModule;
assert.ok(frontendSource.includes('id="asp-title-') && frontendSource.includes('id="asp-equipment-fee-'), "Admin UI can edit complete specialist service details and equipment fee");
assert.ok(bookingViewsModule.includes("одноразово при першому візиті"), "Booking UI explains the first-visit equipment fee");
console.log("Specialist service editor and first-visit equipment fee checks passed.");

const serviceCleanupMigration = await readFile(new URL("../supabase/migrations/20261215120334_service_catalog_cleanup.sql", import.meta.url), "utf8");
assert.ok(serviceCleanupMigration.includes("remove_specialist_service") && serviceCleanupMigration.includes("admin_remove_service"), "Service cleanup RPCs are tracked");
assert.ok(serviceCleanupMigration.includes("patient_service_equipment_charges") && serviceCleanupMigration.includes("service_archived"), "Service history is preserved when a service is removed");
assert.ok(apiSource.includes("const activeSpecialistIds = new Set") && apiSource.includes("const activeLinks = (ss.data ?? []).filter"), "Patient catalog only exposes services linked to active specialists");
assert.ok(apiSource.includes('sb.rpc("remove_specialist_service"') && apiSource.includes('sb.rpc("admin_remove_service"'), "Specialist and admin service deletion use safe database cleanup");
assert.ok(apiSource.includes("duplicateWarning") && apiSource.includes("toLocaleLowerCase(\"uk-UA\")"), "Duplicate-name warning is scoped to the same specialist without blocking creation");
assert.ok(actionsModule.includes("result.duplicate_warning") && actionsModule.includes("admin-service-delete"), "Specialists receive a non-blocking duplicate warning and admins can delete services");
assert.ok(apiSource.includes('need(user, ["admin"])') && apiSource.includes('case "POST /admin/service/delete"'), "Only administrators can globally delete a service");
assert.ok(apiSource.includes('const STAFF = ["specialist", "admin"]') && apiSource.includes('need(user, ["admin", "moderator"])'), "Moderator permissions remain unchanged");
console.log("Service catalog cleanup and duplicate-name checks passed.");

assert.ok(frontendSource.includes('id="admin-specialist-photo-file"') && frontendSource.includes("admin/specialist/photo/upload/sign") && frontendSource.includes("admin/specialist/photo/upload/complete"), "Admins can upload a specialist profile photo from a local file");
assert.ok(apiSource.includes('case "POST /admin/specialist/photo/upload/sign"') && apiSource.includes('case "POST /admin/specialist/photo/upload/complete"') && apiSource.includes('need(user, ["admin"])'), "Admin specialist photo upload is authorized and stored in specialist-assets");

assert.ok(frontendSource.includes('id="admin-specialist-certificate-files"') && frontendSource.includes("admin/specialist/media/upload/sign") && frontendSource.includes("admin/specialist/media/upload/complete"), "Admins can upload multiple specialist certificates and diplomas");
assert.ok(frontendSource.includes("admin-specialist-media-delete") && apiSource.includes('case "POST /admin/specialist/media-delete"'), "Admins can remove specialist certificate files");
assert.ok(apiSource.includes('case "POST /admin/specialist/media/upload/sign"') && apiSource.includes('need(user, ["admin"])'), "Certificate uploads are admin-only and scoped to the selected specialist");

assert.ok(apiSource.includes('credentials_media: (Array.isArray(s.credentials_media)') && apiSource.includes('admin/specialist/media/upload/complete'), "Admin specialist overview returns document URLs after upload");


assert.ok(informationModule.includes("function legalFooter()") && informationModule.includes("function viewLegal()"), "Legal documents are accessible from a compact in-app footer");
assert.ok(informationModule.includes("legal-open") && informationModule.includes("legal-back"), "Users can open and leave the legal documents center");
for (const documentTitle of ["Користувацька угода","Правила для спеціалістів","Політика конфіденційності","Авторські права та інтелектуальна власність"]) {
  assert.ok(informationModule.includes(documentTitle), `Legal document is present: ${documentTitle}`);
}
assert.ok(informationModule.includes("безпосередньо спеціалісту після особистої зустрічі") && informationModule.includes("готівкою або переказом на банківську картку"), "Current payment terms direct clients to pay specialists after the in-person service");
assert.ok(css.includes(".legal-footer-link") && css.includes(".legal-document") && css.includes(".legal-copy"), "Legal document center uses compact responsive styling");
assert.ok(html.includes("20261217.01"), "Frontend assets use refreshed cache version after booking location UI changes");
console.log("Legal documents center regression checks passed.");

assert.ok(adminModule.includes("Array.isArray(S.admin.services)?S.admin.services:[]") && adminModule.includes("Array.isArray(S.admin.specialists)?S.admin.specialists:[]"), "Admin editor safely handles null specialist and service collections");
assert.ok(adminActionsModule.includes("Array.from($('input[data-service]:checked')||[])"), "Admin save safely handles an empty or null service checkbox collection");
assert.ok(adminModule.includes("admin-location-editor") && adminModule.includes('id="loc-region"') && adminModule.includes('id="loc-travel"'), "Admin specialist editor exposes service area and travel settings");
assert.ok(adminActionsModule.includes("location_settings") && adminActionsModule.includes("loc-additional"), "Admin specialist editor saves service area and travel settings");
assert.ok(apiSource.includes('case "POST /admin/specialist"') && apiSource.includes("patch.location_settings"), "Admin API validates and persists specialist service-area settings");
assert.ok(apiSource.includes("location_settings"), "Specialist service-area settings are stored by the API");
assert.ok(apiSource.includes("Для додаткового населеного пункту вкажіть назву й область"), "API validates additional service-area settlements");
assert.ok(locationModule.includes("function specialistPlaces(p)") && bookingViewsModule.includes("booking-location"), "Client location filter is generated from specialist coverage");
assert.ok(specialistModule.includes("loc-studio") && specialistModule.includes("loc-base-visit") && specialistModule.includes("loc-radius") && specialistModule.includes("loc-additional") && specialistModule.includes("loc-excluded"), "Specialist can configure studio, travel radius, included and excluded places");
assert.ok(specialistModule.includes("loc-fee-mode") && specialistModule.includes("loc-fee-amount"), "Specialist can define travel fee terms");
assert.ok(css.includes(".specialist-location-summary") && css.includes(".location-filter"), "Service area UI styles are present");
assert.ok(html.includes("20261217.01"), "Service area and booking assets use refreshed cache version");
assert.ok(js.includes("refreshVisibleAppointments") && js.includes("setInterval(refreshVisibleAppointments,8000)") && js.includes("visibilitychange"), "Patient and specialist appointment lists refresh automatically without a page reload");

assert.ok(actionsModule.includes("x[3]==='кабінет'") && actionsModule.includes("x[3]==='обидва'"), "Additional locations support studio, travel, or both");
assert.ok(apiSource.includes('["studio","visit","both"].includes(x?.mode)'), "API validates each additional location mode");

const serviceAreaMigration = await readFile(new URL("../supabase/migrations/20261216073042_specialist_service_areas.sql", import.meta.url), "utf8");
assert.ok(serviceAreaMigration.includes("public.specialists") && serviceAreaMigration.includes("location_settings"), "Service-area migration filename matches the applied production version");
assert.ok(locationModule.includes("function discoverNearbySettlements()"), "Specialists can discover nearby settlements automatically");
assert.ok(locationModule.includes("nominatim.openstreetmap.org/search") && locationModule.includes("overpass-api.de/api/interpreter"), "Nearby settlement discovery uses OSM geocoding and Overpass");
assert.ok(specialistModule.includes('data-a="geo-discover"') && specialistModule.includes("geo-discover-status"), "Nearby settlement search has an actionable control and status");
assert.ok(css.includes("#geo-discover-status"), "Nearby settlement search status is styled");

assert.ok(html.includes('<nav id="nav" aria-label="Навігація"></nav>'), "Primary navigation has an accessible label");
assert.ok(js.includes("const primary=navItems.filter") && js.includes("nav-label-full") && js.includes("nav-label-compact") && js.includes('aria-current="'), "Role navigation renders accessible full and compact labels");
assert.ok(css.includes("#nav .nav-item") && css.includes("@media(max-width:600px)") && css.includes("justify-content:space-between"), "Shared navigation has balanced desktop and compact mobile layouts");
assert.ok(css.includes("@media(max-width:350px)") && css.includes("safe-area-inset-bottom"), "Navigation supports narrow phones and device safe areas");

assert.ok(partnerModule.includes("Подати заявку на партнерство") && partnerModule.includes("data-partner-action=\"open-application\""), "Eligible users have a clear partner application CTA");
assert.ok(partnerModule.includes("pendingApp=apps.find") && partnerModule.includes("Повторно подавати її не потрібно"), "Partner cabinet hides duplicate submission while an application is pending");
assert.ok(apiSource.includes('.in("status", ["new", "reviewing", "needs_info"])') && apiSource.includes("У вас уже є партнерська заявка на розгляді"), "Partner application API rejects duplicate pending applications");


const referralMigration = await readFile(new URL("../supabase/migrations/20261218100000_partner_referrals.sql", import.meta.url), "utf8");
assert.ok(referralMigration.includes("partner_referral_codes") && referralMigration.includes("partner_referral_clicks") && referralMigration.includes("enable row level security"), "Referral codes and click attribution are stored in RLS-protected tables");
assert.ok(apiSource.includes('path === "/referral/click"') && apiSource.includes("applyReferralConversion") && apiSource.includes('case "GET /admin/referrals"'), "Referral click tracking, registration attribution, and admin statistics are implemented");
assert.ok(adminModule.includes("if(S.at==='referrals')S.adminReferrals=(await api('/admin/referrals')).referrals"), "Admin referrals tab loads statistics from the admin referrals API");
assert.ok(apiSource.includes('case "POST /partner/referrals/rotate"') && apiSource.includes('access.member_role !== "owner"'), "Only partner owners can rotate referral links");
assert.ok(partnerModule.includes("partner-referral-card") && partnerModule.includes("copy-referral") && partnerModule.includes("rotate-referral"), "Partner owner and manager have referral controls and statistics");
assert.ok(partnerModule.includes("team.my_role==='owner'?'<button") && partnerModule.includes("team.my_role==='owner'?'Власник"), "Manager cannot see the owner-only referral rotation button");
assert.ok(partnerModule.includes("teamEnabled=profile.partner_type==='salon_spa_studio'") && partnerModule.includes("реферальну програму"), "Partner cabinet renders team management only for salon, SPA and studio profiles while keeping referral access");
assert.ok(partnerModule.includes("masaj_partner_invite_pending") && partnerModule.includes("localStorage.removeItem('masaj_partner_invite_pending')"), "Partner invitation token survives browser email confirmation and is cleared after acceptance");
assert.ok(partnerModule.includes("accepted.became_owner?'Ви стали власником партнерського профілю.'") && partnerModule.includes("Вас запросили до партнерства"), "Admin ownership invitations show correct partner wording and ownership success state");
assert.ok(apiSource.includes('expectedType && data.partner_type !== expectedType') && apiSource.includes('await requireApprovedPartnerProfile(profileId, "salon_spa_studio")') && apiSource.includes('await requireApprovedPartnerProfile(invitation.partner_profile_id, "salon_spa_studio")'), "Server restricts salon team invitations, role changes and member removal to approved salon profiles");
assert.ok(apiSource.includes('const teamEnabled = partnerProfile.partner_type === "salon_spa_studio"') && apiSource.includes('teamEnabled && ["owner", "manager"].includes(access.member_role)'), "Non-salon partner profiles do not expose team member or invitation data through the team endpoint");
const partnerTeamMigration = await readFile(new URL("../supabase/migrations/20261218170000_partner_specialist_team_consent.sql", import.meta.url), "utf8");
assert.ok(partnerTeamMigration.includes("partner_team_specialists") && partnerTeamMigration.includes("status in ('pending','active','declined','removed')") && partnerTeamMigration.includes("enable row level security") && partnerTeamMigration.includes("revoke all"), "Specialist team links require explicit consent and are protected by RLS");
assert.ok(apiSource.includes('case "POST /partner/team/specialists/invite"') && apiSource.includes('case "POST /partner/team/specialists/respond"') && apiSource.includes('case "POST /partner/team/specialists/remove"') && apiSource.includes("canManagePartnerSpecialist"), "Specialist invitations, consent, removal and partner-only management checks are implemented server-side");
assert.ok(apiSource.includes('notification_type: decision === "active" ? "partner_team_specialist_joined" : "partner_team_specialist_declined"') && apiSource.includes('in("member_role", ["owner", "manager"])') && apiSource.includes("sendTrackedTelegramNotification(noticeId, manager.user_id"), "Salon owners and managers receive in-app and Telegram notices when a specialist accepts or declines an invitation");
assert.ok(apiSource.includes('case "POST /partner/team/specialists/cancel-invite"') && apiSource.includes('link.status !== "pending"') && apiSource.includes('status: "removed", responded_at: new Date().toISOString()'), "Owners and managers can cancel only pending specialist invitations");
assert.ok(apiSource.includes('existing?.status === "pending"') && apiSource.includes('"partner-team-specialist:" + link.id + ":" + crypto.randomUUID()'), "Duplicate pending specialist invites are blocked and each re-invitation gets a fresh notification");

assert.ok(apiSource.includes('if (member?.membership_source === "specialist_team") {') && !apiSource.includes('member?.membership_source === "specialist_team" && member.member_role === "member"'), "Unlinking a specialist revokes their invitation-derived partner membership even after promotion to manager");
assert.ok(apiSource.includes('// Removing a partner member must also unlink any active specialist profile they own.') && apiSource.includes('.eq("partner_profile_id", profileId).eq("specialist_id", targetSpecialist.id).eq("status", "active")'), "Removing a partner member also removes their active salon team link so they cannot remain in the public team/catalog");
assert.ok(partnerModule.includes("data-specialist-form") && partnerModule.includes("accept-specialist-invite") && partnerModule.includes("decline-specialist-invite") && partnerModule.includes("remove-specialist"), "Partner UI exposes specialist invitations, consent decisions and removal actions");
assert.ok(partnerModule.includes('data-partner-action="cancel-specialist-invite"') && partnerModule.includes("cancel-specialist-invite") && partnerModule.includes("cancel-invite"), "Partner UI exposes and handles cancellation of pending specialist invitations");

const renderedPartnerActions = new Set([...partnerModule.matchAll(/data-partner-action="([^"]+)"/g)].map(match => match[1]));
const handledPartnerActions = new Set([...partnerModule.matchAll(/action\s*===?\s*['"]([^'"]+)['"]/g)].map(match => match[1]));
for (const action of renderedPartnerActions) assert.ok(handledPartnerActions.has(action), `Partner action button "${action}" must have a wired handler`);
const renderedTrainingActions = new Set([...partnerModule.matchAll(/data-training-action="([^"]+)"/g)].map(match => match[1]));
for (const action of renderedTrainingActions) assert.ok(handledPartnerActions.has(action), `Training-center action button "${action}" must have a wired handler`);

assert.ok(apiSource.includes('case "POST /partner/profile/update"') && partnerModule.includes("data-partner-profile-form"), "Partner owners can edit their own standardized profile without admin intervention");
assert.ok(partnerModule.includes('name="region"') && partnerModule.includes('name="district"') && partnerModule.includes('name="settlement"') && partnerModule.includes("location_settings={base:"), "Salon and training center owners can save structured region, district and settlement details");
assert.ok(partnerModule.includes('["salon_spa_studio","training_center"].includes(p.partner_type)'), "Location editor is restricted to salon and training center partner profiles");
assert.ok(apiSource.includes('partner_type","training_center").eq("status","approved")') && apiSource.includes('location,location_settings,phone,website,public_slug'), "Training center catalog returns structured location settings for regional filtering");
assert.ok(apiSource.includes("location_settings") && apiSource.includes("Вкажіть область і населений пункт закладу") && apiSource.includes("partner_profiles(id,partner_type,display_name,description,phone,email,website,location,location_settings"), "Partner location settings are persisted and returned by the public and owner APIs");
assert.ok(bookingViewsModule.includes("function partnerPlaces(p)") && bookingViewsModule.includes("filter(inSelectedArea)") && bookingViewsModule.includes("visibleSalons") && bookingViewsModule.includes("visibleTrainingCenters"), "The same region and settlement filters include salons and training centers as well as specialists");
assert.ok(apiSource.includes('case "GET /partner/directory"') && apiSource.includes('patch.public_consent_at') && partnerModule.includes("partner-public-consent") && partnerModule.includes("partner-directory-card"), "Partners can explicitly consent to a public directory profile and control its publication themselves");
assert.ok(partnerModule.includes('name="logo_url"') && partnerModule.includes('name="is_public"'), "Partner profile editor includes a logo and public visibility controls");
assert.ok(partnerModule.includes("Командне керування доступне лише для категорії") && partnerModule.includes("адміністратор може змінити категорію"), "Partner profiles outside the salon category explain why team management is unavailable and where the category can be changed");

assert.ok(apiSource.includes('case "POST /admin/partner/profile/type"') && adminModule.includes("admin-partner-type-save") && adminActionsModule.includes("admin-partner-type-save"), "Only admins can change partner category, including enabling salon team features when appropriate");
const teamDeleteMigration = await readFile(new URL("../supabase/migrations/20261218171000_partner_team_specialist_delete_cascade.sql", import.meta.url), "utf8");
assert.ok(teamDeleteMigration.includes("partner_team_specialists_specialist_id_fkey") && teamDeleteMigration.includes("on delete cascade"), "Deleting a specialist profile also cleans up its partner team link");
assert.ok(apiSource.includes('const canManageTeam = ["owner", "manager"].includes(access.member_role)') && apiSource.includes('const userFields = canManageTeam ? "id,full_name,username,phone,email" : "id,full_name,username"'), "Only partner owners and managers can see specialist contact details and pending team invitations");



assert.ok(apiSource.includes('await requireApprovedPartnerProfile(profileId, "salon_spa_studio")') && apiSource.includes('!invitation.admin_target_email && invitation.partner_profiles?.partner_type !== "salon_spa_studio"'), "Only approved salon team invitations can add members; administrator-created future-owner invitations remain valid for every partner category");
assert.ok(apiModule.includes("X-Referral-Click-Id") && referralModule.includes("/referral/click") && html.includes("modules/referral.js"), "Referral click attribution is preserved from landing page through authenticated API calls");
assert.ok(apiSource.includes('access.member_role !== "owner"') && apiSource.includes("Менеджер може видаляти лише звичайних учасників") && apiSource.includes("Запрошувати учасників можуть лише власник або менеджер"), "Server enforces owner-only role changes and manager limits for team actions");
assert.ok(partnerModule.includes("team.my_role==='owner'?'<button") && partnerModule.includes("team.my_role==='owner'?'Власник може оновити") && partnerModule.includes("Менеджер може копіювати"), "Owner and manager referral buttons are shown according to their permissions");
assert.ok(adminModule.includes('data-a="admin-partner-create-open"') && adminModule.includes('id="ap-phone"') && adminModule.includes('Телефон майбутнього власника') && adminModule.includes('Партнер і реферальне посилання створюються одразу') && !adminModule.includes('id="ap-owner-email"') && adminModule.includes('Створити партнера і рефералку'), "Admin can create partner and referral before the future owner registers, using phone only");
assert.ok(adminActionsModule.includes("admin-partner-create-open") && adminActionsModule.includes("admin-partner-create-cancel") && adminActionsModule.includes("admin-partner-create"), "Admin partner creation controls are connected to handlers");
assert.ok(apiSource.includes('case "POST /admin/partner/owner-invitations"') && apiSource.includes('status: "cancelled"') && apiSource.includes('phone_normalized: ownerPhone') && apiSource.includes('partnerclaim_'), "Admin can create a phone-bound one-time owner invite and replacing it invalidates the previous pending invitation");
assert.ok(partnerModule.includes("data-owner-invite-form") && partnerModule.includes("copy-owner-invite") && partnerModule.includes("Персональне запрошення власника"), "Partner profile dashboard renders a copyable personal owner invitation separately from referral tracking");
assert.ok(apiSource.includes('case "POST /admin/partner/profiles"') && apiSource.includes('need(user, ["admin"])') && apiSource.includes('member_role: "owner"') && apiSource.includes("newReferralCode()"), "Admin can create an approved partner profile with an owner and automatic referral code");
assert.ok(adminModule.includes('data-a="admin-referral-create"') && adminModule.includes('data-a="admin-referral-copy"') && adminActionsModule.includes("admin-referral-create") && adminActionsModule.includes("admin-referral-copy"), "Admin referrals tab exposes create-missing-code and copy-link controls");
assert.ok(apiSource.includes('case "POST /admin/partner/referrals/create"') && apiSource.includes('need(user, ["admin"])'), "Only administrators can create a missing referral code for an approved partner");
assert.ok(apiSource.includes('const ownerPhone = body.owner_phone') && apiSource.includes('phone_normalized: ownerPhone') && apiSource.includes('token_hash: claimTokenHash') && apiSource.includes('owner_user_id: user.id') && apiSource.includes('owner_registered: false') && apiSource.includes('partnerclaim_'), "Admin creates an approved provisional partner profile and referral before the future owner registers");
assert.ok(apiSource.includes('partner_owner_claims').toString() && apiSource.includes('invite_url: inviteUrl') && apiSource.includes('newReferralCode()'), "Pending partner owner claim keeps the referral code active and returns a Telegram invite");
assert.ok(apiSource.includes('await sb.from("partner_referral_codes").delete().eq("partner_profile_id", profile.id)') && apiSource.includes('await sb.from("partner_members").delete().eq("partner_profile_id", profile.id)') && apiSource.includes('await sb.from("partner_profiles").delete().eq("id", profile.id)'), "Admin partner creation rolls back partial profile, referral and membership records if the pending claim cannot be saved");
assert.ok(apiSource.includes('const invitationEmail = invitation.admin_target_email || invitation.target_email_normalized') && apiSource.includes('if (invitationEmail && user.email && String(user.email).trim().toLowerCase() !== String(invitationEmail).trim().toLowerCase())') && apiSource.includes('became_owner: !!invitation.admin_target_email'), "Invitee with a stored email must match the target; Telegram-only accounts without email may accept the one-time invite");
assert.ok(apiSource.includes('member_role: invitation.admin_target_email ? "owner" : "member"') && apiSource.includes('update({ owner_user_id: user.id })'), "Accepting an admin pre-registration invitation transfers partner ownership to the invitee");
assert.ok(adminModule.includes('value="salon_spa_studio"') && adminModule.includes('value="brand_supplier"') && adminModule.includes('value="training_center"'), "Admin partner form uses the partner types allowed by the database schema");
assert.ok(adminActionsModule.includes('if(result.invite_url)') && adminActionsModule.includes('result.invite_url'), "Admin receives and can copy the invitation link for a future owner who has not registered");

const adminInviteMigration = await readFile(new URL("../supabase/migrations/20261218120000_admin_partner_invitations.sql", import.meta.url), "utf8");
assert.ok(adminInviteMigration.includes("admin_target_email"), "Admin partner invitations can retain an email target without requiring email verification");
assert.ok(apiSource.includes('case "POST /admin/partner/invitations"') && apiSource.includes('need(user, ["admin"])') && apiSource.includes("admin_target_email: targetEmail"), "Only administrators can create email-targeted partner invitation links");

assert.ok(adminModule.includes('data-a="admin-partner-invite"') && adminModule.includes('Запросити учасника') && adminModule.includes('data-a="admin-partner-owner-invite"') && adminModule.includes('Запросити нового власника'), "Admin UI separates salon team-member invitations from partner ownership transfers");
assert.ok(adminActionsModule.includes("invite_role:'member'") && adminActionsModule.includes("api('/admin/partner/owner-invitations'") && adminActionsModule.includes("root.confirm") && adminActionsModule.includes("Після прийняття запрошення поточний власник втратить право власності"), "Admin member invitations and phone-bound ownership transfers use separate actions with explicit ownership confirmation");
assert.ok(apiSource.includes('const inviteRole = body.invite_role === "owner" ? "owner" : "member"') && apiSource.includes('inviteRole === "owner" ? { admin_target_email: targetEmail } : { target_email_normalized: targetEmail }'), "Admin member invitations do not silently transfer partner ownership");
assert.ok(apiSource.includes('const invitationEmail = invitation.admin_target_email || invitation.target_email_normalized') && apiSource.includes('became_owner: !!invitation.admin_target_email'), "Invite acceptance checks the target email while only owner invitations transfer ownership");
assert.ok(apiSource.includes("target_account_found: !!targetUser?.id") && apiSource.includes("partner_invitation"), "Admin invitations notify a matching existing app account when available");
assert.ok(adminModule.includes('data-a="admin-partner-invite"') && adminActionsModule.includes("admin-partner-invite"), "Admin partner profile view has a working invite action");
assert.ok(apiSource.includes('invite_method: targetPhone ? "phone" : "link"') && apiSource.includes("partner_invite=") && apiSource.includes("target_phone_normalized: targetPhone"), "Admin phone-bound invite links can be accepted after registration without requiring a verified email");
assert.ok(partnerModule.includes("inv.admin_target_email"), "Partner team invitation list shows the email targeted by an administrator");
assert.ok(partnerModule.includes("partner-overview-stats") && partnerModule.includes("partner-section-nav") && partnerModule.includes('id="partner-profiles"') && partnerModule.includes('id="partner-applications"') && partnerModule.includes('id="partner-directory"'), "Partner cabinet has a responsive overview, section navigation and stable anchors for profiles, applications and directory");
assert.ok(css.includes(".partner-overview-stats") && css.includes(".partner-section-nav") && css.includes("@media(max-width:520px)"), "Partner cabinet visual system includes responsive overview, sticky navigation and mobile layouts");
assert.ok(informationModule.includes("13. Правила партнерської програми") && informationModule.includes("17. Запрошення та реферальні посилання") && informationModule.includes("18. Дані клієнтів і відповідальність партнера"), "User agreement includes partner program rules, invitation/referral limitations and customer-data responsibilities");
assert.ok(partnerModule.includes("const hasLocationFields=!!form.querySelector('[name=region]')") && partnerModule.includes("if(hasLocationFields)values.location_settings=") && partnerModule.includes("else delete values.location_settings"), "Partner profile saves send location settings only for salon and training-center forms, so specialist and brand profiles are not rejected");
assert.ok(apiSource.includes('if (body.location_settings !== undefined && !["salon_spa_studio", "training_center"].includes(partnerType))'), "Server continues to restrict location settings to partner types that support structured locations");

assert.ok(salonServiceMigration.includes("create table if not exists public.partner_salon_services") && salonServiceMigration.includes("partner_salon_service_specialists") && salonServiceMigration.includes("custom_price") && salonServiceMigration.includes("custom_duration_minutes"), "Salon-owned service catalog and optional per-specialist price/duration overrides have dedicated tables");
assert.ok(salonServiceMigration.includes("enable row level security") && salonServiceMigration.includes("revoke all"), "Salon service tables are protected by RLS and are not directly exposed to client roles");
assert.ok(salonServiceIsolationMigration.includes("add column if not exists title") && salonServiceIsolationMigration.includes("add column if not exists price") && salonServiceIsolationMigration.includes("update public.partner_salon_services") && salonServiceIsolationMigration.includes("set not null"), "Salon-owned title, description, duration and price are stored independently from the shared services catalog");
const salonServiceWriteApi = apiSource.slice(apiSource.indexOf('case "POST /partner/salon/service":'), apiSource.indexOf('case "GET /partner/invitations":'));
assert.ok(salonServiceWriteApi.includes('update({ title, description, duration_minutes: duration, price, is_active: true, updated_at:') && !salonServiceWriteApi.includes('sb.from("services")\n        .update({ title') && !salonServiceWriteApi.includes('sb.from("services").update({ is_active: false })'), "Editing or archiving a salon service never mutates the shared services catalog");
assert.ok(apiSource.includes('title: salonService.title, description: salonService.description') && apiSource.includes('custom_price ?? salonService.price') && apiSource.includes('custom_duration_minutes ?? salonService.duration_minutes'), "Salon bookings resolve the salon-owned price and duration, with optional per-specialist overrides");
assert.ok(apiSource.includes('select("partner_profile_id,service_id,title,description,duration_minutes,price,is_active")') && apiSource.includes('const entry: Any = { ...base, specialists: [], salon_profile_id: profile.id, booking_mode: "salon" }'), "The public salon catalog reads its own service fields and does not merge personal specialist services into the salon menu");

assert.ok(apiSource.includes('case "GET /partner/salon/services"') && apiSource.includes('case "POST /partner/salon/service"') && apiSource.includes('case "POST /partner/salon/service/delete"'), "Salon owners and managers have read, create, update and archive service endpoints");
assert.ok(apiSource.includes("requireSalonManager") && apiSource.includes("validateSalonSpecialists") && apiSource.includes("partner_team_specialists"), "Salon service management is restricted to its owner/manager and specialists who accepted team membership");
assert.ok(apiSource.includes("partner_salon_service_specialists") && apiSource.includes("salonProfileId") && apiSource.includes("Цей спеціаліст не надає обрану послугу в цьому салоні"), "Availability and appointment creation validate that the selected specialist is assigned to the salon-owned service");
assert.ok(apiSource.includes("salonServiceRows") && apiSource.includes("salonServiceSpecialistRows") && apiSource.includes('booking_mode: "salon"'), "Public catalog includes salon-owned services separately from specialists' personal services");
assert.ok(apiSource.includes("for (const result of [sp, sv, ss, reviewRows, chargedRows, salonRows, teamRows, salonServiceRows, salonServiceSpecialistRows, brandRows, brandProductRows, centerRows, courseRows, instructorRows, sessionRows, enrollmentRows])") && apiSource.includes("if (result.error) throw dbError(result.error);"), "Public catalog surfaces database failures rather than silently presenting incomplete specialist, salon, brand or training results");
assert.ok(partnerModule.includes("data-salon-service-form") && partnerModule.includes("edit-salon-service") && partnerModule.includes("archive-salon-service"), "Salon partner cabinet supports adding, editing, assigning and hiding its own services");
assert.ok(partnerModule.includes("Особисті послуги та ціни спеціалістів не змінюються"), "Salon service editor clearly preserves specialists' personal service catalogs and prices");
assert.ok(js.includes("S.svc.salon_profile_id") && js.includes("salon_profile_id:S.svc.salon_profile_id") && navigationActionsModule.includes("salon_profile_id:service.salon_profile_id"), "Salon context is passed through day availability, time slots and final appointment creation");
assert.ok(js.includes("salonSelected:null,salonBooking:false"), "Successful salon booking clears salon selection so the next booking starts from the main catalog");
assert.ok(css.includes(".partner-salon-services") && css.includes("@media(max-width:560px){.partner-salon-services"), "Salon service management has responsive mobile styles");


assert.ok(brandProductMigration.includes("create table if not exists public.partner_brand_products") && brandProductMigration.includes("availability") && brandProductMigration.includes("product_url"), "Brand suppliers have a dedicated product catalog with stock status and external product links");
assert.ok(brandProductMigration.includes("enable row level security") && brandProductMigration.includes("revoke all"), "Brand product catalog is RLS-protected and not directly exposed to client roles");
assert.ok(apiSource.includes('case "GET /partner/brand/products"') && apiSource.includes('case "POST /partner/brand/product"') && apiSource.includes('case "POST /partner/brand/product/delete"'), "Brand owners and managers can read, create, edit and archive products");
assert.ok(apiSource.includes("requireBrandManager") && apiSource.includes("partner_brand_products") && apiSource.includes("product_url"), "Brand product endpoints enforce partner membership and validate external product links");
assert.ok(apiSource.includes("brandRows") && apiSource.includes("brandProductRows") && apiSource.includes("brandSuppliers"), "Public catalog returns approved and consented brand suppliers with active products");
assert.ok(partnerModule.includes("data-brand-product-form") && partnerModule.includes("edit-brand-product") && partnerModule.includes("archive-brand-product"), "Brand supplier cabinet supports product creation, editing and hiding");
assert.ok(bookingViewsModule.includes("brand-supplier-directory") && bookingViewsModule.includes("Переглянути товар") && bookingViewsModule.includes("brandSuppliers"), "Public booking catalog displays brand products and links to the supplier's product page");
assert.ok(css.includes(".partner-brand-products") && css.includes(".brand-supplier-directory") && css.includes("@media(max-width:560px){.partner-brand-products"), "Brand product catalogue is responsive on mobile");


assert.ok(apiShared.includes("recordNotificationDelivery") && apiShared.includes("createInAppNotification") && apiShared.includes("sendTrackedTelegramNotification"), "Shared notification helpers record in-app and Telegram delivery attempts, successes, failures and skipped channels");
assert.ok(apiSource.includes('case "GET /notifications"') && apiSource.includes('from("notification_deliveries")') && apiSource.includes("deliveries:"), "Notification API returns per-channel delivery statuses to the signed-in user");
assert.ok(apiSource.includes("createInAppNotification") && apiSource.includes("sendTrackedTelegramNotification") && apiSource.includes("appointment_reminder_24h") && apiSource.includes("appointment_chat_message"), "Partner, training, booking, chat and reminder events create tracked in-app and Telegram notifications");
assert.ok(notificationModule.includes("deliveryHtml") && notificationModule.includes("Telegram: надіслано") && notificationModule.includes("Telegram: не підключено"), "Notification center displays whether Telegram delivery was sent, failed or skipped");
assert.ok(css.includes(".notification-deliveries") && css.includes(".notification-delivery.failed") && css.includes(".notification-delivery.sent"), "Notification delivery status labels have distinct readable styles");

console.log("Partner referral and owner/manager permission regression checks passed.");

// Deferred admin-created partner ownership: referral exists before registration and Telegram contact is required to claim.
const ownerClaimMigration = await readFile(new URL("../supabase/migrations/20261218150000_partner_owner_phone_claims.sql", import.meta.url), "utf8");
assert.ok(ownerClaimMigration.includes("partner_owner_claims") && ownerClaimMigration.includes("claim_partner_owner") && ownerClaimMigration.includes("phone_normalized=p_phone_normalized") && ownerClaimMigration.includes("member_role='owner'"), "Pending partner owner claims are bound to a verified phone and atomically assign owner membership");
assert.ok(apiSource.includes("partner_owner_claims").toString() && apiSource.includes("owner_registered: false") && apiSource.includes("partnerclaim_"), "Admin can create partner profile and referral before the future owner registers, returning a Telegram claim link");
assert.ok(telegramBotSource.includes("awaiting_partner_owner_contact") && telegramBotSource.includes("request_contact: true") && telegramBotSource.includes("Number(contact.user_id) !== Number(from.id)") && telegramBotSource.includes("claim_partner_owner"), "Telegram bot verifies that the invitee shares their own matching contact before assigning partner ownership");

assert.ok(patientModule.includes('Підтвердити номер телефону') && patientModule.includes('start=verifyphone'), "Patient profile shows a Telegram phone-confirmation action");
assert.ok(telegramBotSource.includes('["awaiting_phone_verification", "awaiting_partner_owner_contact"].includes(state?.state ?? "")') && telegramBotSource.indexOf('state.state === "awaiting_phone_verification"') > telegramBotSource.indexOf('const contact = msg.contact'), "Telegram contact handler accepts both ordinary phone verification and partner owner claims");
assert.ok(telegramBotSource.includes('command: "partner"') && telegramBotSource.includes('text?.startsWith("/partner")') && telegramBotSource.includes('MINI_APP_URL + "?open=partners"'), "Telegram bot exposes a partner command that opens the partner section directly");
assert.ok(telegramBotSource.includes('command: "help"') && telegramBotSource.includes('text?.startsWith("/help")') && telegramBotSource.includes('setMyCommands'), "Telegram bot publishes a discoverable command menu and help instructions");

assert.ok(telegramBotSource.includes('startParam === "verifyphone"') && telegramBotSource.includes('awaiting_phone_verification') && telegramBotSource.includes('users").update({ phone, phone_verified_at: new Date().toISOString() })'), "Telegram bot can verify and save the user's own phone into their Masaj profile");
assert.ok(telegramBotSource.includes('Number(contact.user_id) !== Number(from.id)') && telegramBotSource.includes('raw.replace(/\\D/g') && telegramBotSource.includes('/^0\\d{9}$/'), "Phone confirmation accepts only the account owner's Telegram contact and normalizes phone numbers");
assert.ok(partnerModule.includes('id="partner-manual-invite-form"') && partnerModule.includes('id="partner-manual-invite-url"') && partnerModule.includes('partnerclaim_') && partnerModule.includes('partner_invite='), "Partner tab exposes a manual invitation-link field for owner claims and team invitations");
assert.ok(partnerModule.includes('звичайне реферальне посилання') || partnerModule.includes('звичайне рекламне посилання') || partnerModule.includes('Звичайне посилання з ?ref='), "Partner tab explains that public referral tracking links do not grant partner ownership");
assert.ok(partnerModule.includes("const accepted=await api('/partner/invitations/accept'") && partnerModule.includes("accepted.became_owner?"), "Accept invitation action correctly reports owner transfer versus team membership");

assert.ok(js.includes('Підтвердити номер телефону') && js.includes('start=verifyphone') && js.includes('account-security-actions'), "Phone confirmation is shown beside the Telegram-linked account/security controls");
assert.ok(js.includes('const phoneVerifiedAt=S.me?.user?.phone_verified_at') && js.includes('const phoneConfirmAction=phoneVerifiedAt?') && js.includes('const phoneConfirmButton=phoneVerifiedAt?'), "Account security phone confirmation actions are hidden only after the phone is verified");
assert.ok(patientModule.includes("const phoneAction=p.phone_verified_at?'':S.me?.user?.telegram_id?") && patientModule.includes("profile-contact-actions") && patientModule.includes("Для підтвердження номера потрібен Telegram"), "Patient profile only offers Telegram phone confirmation when a Telegram account is linked");


assert.ok(html.includes('telegram-web-app.js" defer') && html.includes('supabase-js@2" defer') && html.includes('tus.min.js" defer'), "Third-party scripts are deferred so they do not block HTML parsing");
assert.ok(html.includes('app.js?v=20261228.02'), "Optimized startup code uses a fresh cache version so browsers load the updated script");

assert.equal((fkIndexMigration.match(/create index if not exists/g) || []).length, 12, "All 12 foreign-key indexes reported missing by Supabase Performance Advisor are tracked in migration history");

assert.ok(apiSource.includes('partner_profiles").select("id,display_name,description,location,location_settings,phone,website,public_slug') && apiSource.includes('partner_team_specialists").select("partner_profile_id,specialist_id").eq("status","active"'), "Public catalog includes approved public salons and active specialist team links");
assert.ok(apiSource.includes('return { specialists, services: visibleServices, salons, trainingCenters, brandSuppliers }') && apiSource.includes('service_options: [...serviceMap.values()]'), "Salon catalog groups active team services with eligible specialists and prices");
assert.ok(bookingViewsModule.includes('data-a="salon-service"') && bookingViewsModule.includes('data-a="salon-spec"') && bookingViewsModule.includes('Послуги салону'), "Salon booking lets a client select a salon service and then an eligible specialist");
assert.ok(navigationActionsModule.includes("if (a==='salon-service')") && navigationActionsModule.includes("if (a==='salon-spec')") && navigationActionsModule.includes("specialist.service_options.find(x=>x.id===service.id)") && navigationActionsModule.includes("service?.salon_profile_id"), "Salon booking uses the selected specialist-specific service for availability and appointment creation");
assert.ok(js.includes("S.salonBooking&&!S.spec") && js.includes("(!S.salonBooking||!!S.spec)"), "Salon booking cannot advance to calendar until an eligible specialist is selected");

assert.ok(trainingCenterMigration.includes("create table if not exists public.training_courses") && trainingCenterMigration.includes("training_course_sessions") && trainingCenterMigration.includes("training_course_enrollments"), "Training center courses, class groups and learner applications have dedicated database tables");
assert.ok(trainingCenterMigration.includes("enable row level security") && trainingCenterMigration.includes("revoke all") && trainingCenterMigration.includes("to service_role"), "Training tables are RLS-enabled and only the trusted API service role can access them directly");
assert.ok(trainingInstructorInviteMigration.includes("invite_token_hash") && trainingInstructorInviteMigration.includes("phone_normalized"), "Instructor invitations are single-use token links bound to a confirmed phone number");
assert.ok(apiSource.includes('case "GET /partner/training"') && apiSource.includes('case "POST /partner/training/course"') && apiSource.includes('case "POST /partner/training/session"') && apiSource.includes('case "POST /partner/training/enrollment/review"'), "Training center management API supports course, schedule and enrollment operations");
assert.ok(apiSource.includes("async function requireApprovedTrainingCenter") && (apiSource.match(/await requireApprovedTrainingCenter\(/g)||[]).length >= 3, "Training center course status, session management and enrollment review require an approved training-center profile");
assert.ok(apiSource.includes('case "POST /training/enroll"') && apiSource.includes('places_left') && apiSource.includes('invite_status:targetUser?.id') && apiSource.includes('invite_token_hash:null'), "Public course enrollment checks open groups and instructor invitations are supported");
assert.ok(apiSource.includes('update({role:"partner"}).eq("id",targetUser.id).eq("role","patient")') && apiSource.includes('update({role:"partner"}).eq("id",user.id).eq("role","patient")'), "Existing and invited training instructors gain partner workspace access while specialist/admin roles remain unchanged");
assert.ok(partnerModule.includes("function trainingView()") && partnerModule.includes("Керування навчальним центром") && partnerModule.includes("Видати сертифікат"), "Training centers have a separate cabinet with instructor, course and certificate controls");
assert.ok(navigationActionsModule.includes("if (a==='training-course')") && navigationActionsModule.includes("if (a==='training-apply')") && navigationActionsModule.includes("api('/training/enroll'"), "Clients can open a course, select a group and submit an enrollment");
assert.ok(bookingViewsModule.includes("Навчальні центри та курси") && bookingViewsModule.includes("Оберіть групу та дату"), "Public catalog displays training centers and their scheduled courses");
assert.ok(js.includes("partnerArea.trainingView()") && js.includes("Кабінет навчального центру"), "Training center cabinet is available as a separate navigation destination");

assert.ok(partnerModule.includes("data-training-action=\"edit-instructor\"") && partnerModule.includes("data-training-action=\"edit-session\""), "Training center managers can edit instructor profiles and group schedules");
assert.ok(partnerModule.includes("data-training-action=\"certificate\"") && apiSource.includes("certificate_issued_at"), "Training center can track issued learner certificates");

assert.ok(partnerModule.includes("kyivIso=value=>") && partnerModule.includes("timeZone:'Europe/Kyiv'"), "Training group times are saved and edited in the Kyiv time zone regardless of device time zone");

assert.ok(atomicTrainingEnrollmentMigration.includes("for update") && atomicTrainingEnrollmentMigration.includes("No available places") && atomicTrainingEnrollmentMigration.includes("to service_role"), "Training group seat reservation is atomic and the database function is service-role-only");
assert.ok(apiSource.includes('rpc("reserve_training_course_enrollment"'), "Enrollment requests use the atomic seat reservation function to prevent group overbooking");

assert.ok(trainingCenterIndexMigration.includes("training_center_instructors_created_by_user_id_idx") && trainingCenterIndexMigration.includes("training_courses_created_by_user_id_idx"), "Training center creator foreign keys have supporting indexes");

assert.ok(apiSource.includes("async function targetPersonalServiceSpecialistId(user: Any, requested: unknown)") && apiSource.includes('Власник або менеджер салону не може змінювати особистий прайс іншого спеціаліста'), "Partner owners and managers cannot change another team specialist's personal service catalog");
assert.equal((apiSource.match(/targetPersonalServiceSpecialistId\(user,/g) || []).length, 4, "All personal service read, create, update and delete routes use the owner-only service authorization");
assert.ok(specialistModule.includes("canEditSelectedPersonalServices") && specialistModule.includes("Послуги салону додаються окремо в партнерському кабінеті"), "Partner cabinet hides personal service editing while a team specialist is selected");

assert.ok(css.includes("Partner cabinet: mobile-safe layout and resilient text wrapping") && css.includes(".partner-section-nav{") && css.includes("grid-template-columns:repeat(2,minmax(0,1fr))"), "Partner section navigation stays within the mobile viewport in a two-column grid");
assert.ok(css.includes(".partner-member-actions{") && css.includes("grid-template-columns:repeat(2,minmax(0,1fr))") && css.includes("overflow-wrap:anywhere"), "Partner action buttons and long text wrap safely on narrow screens");
assert.ok(css.includes(".partner-page *{box-sizing:border-box}") && css.includes("max-width:100%"), "Partner cabinet descendants cannot force horizontal overflow on mobile");

assert.ok(apiSource.includes("async function notifySalonTeamForAppointment") && apiSource.includes('partner_salon_service_specialists') && apiSource.includes('member_role", ["owner", "manager"]'), "Salon event notifications resolve only the salon that owns the booked service and target its active owners and managers");
const cancelAppointmentSource = apiSource.slice(apiSource.indexOf('case "POST /appointments/cancel"'), apiSource.indexOf('// ----- staff -----'));
assert.ok(cancelAppointmentSource.includes("notifySalonTeamForAppointment") && cancelAppointmentSource.includes('salon_appointment_cancelled'), "Patient cancellations notify the assigned salon team in-app and through tracked Telegram delivery");
const rescheduleRequestSource = apiSource.slice(apiSource.indexOf('case "POST /appointments/reschedule-request"'), apiSource.indexOf('case "POST /appointments/reschedule-request/respond"'));
assert.ok(rescheduleRequestSource.includes("if (patientAccess)") && rescheduleRequestSource.includes("notifySalonTeamForAppointment") && rescheduleRequestSource.includes('salon_appointment_reschedule_requested'), "Patient reschedule proposals notify the assigned salon team without notifying unrelated salons");

const staffDecisionSource = apiSource.slice(apiSource.indexOf('case "POST /staff/decide"'), apiSource.indexOf('case "GET /staff/services"'));
assert.ok(staffDecisionSource.includes("notifySalonTeamForAppointment") && staffDecisionSource.includes("salon_appointment_confirmed") && staffDecisionSource.includes("salon_appointment_rejected"), "Salon owners and active managers receive tracked notifications when a team booking is confirmed or rejected");
const rescheduleResponseSource = apiSource.slice(apiSource.indexOf('case "POST /appointments/reschedule-request/respond"'), apiSource.indexOf('case "POST /appointments/cancel"'));
assert.ok(rescheduleResponseSource.includes("salon_appointment_reschedule_rejected") && rescheduleResponseSource.includes("salon_appointment_reschedule_accepted") && (rescheduleResponseSource.match(/notifySalonTeamForAppointment/g) || []).length === 2, "Salon owners and active managers receive tracked notifications when a reschedule request is accepted or rejected");
assert.ok(rescheduleResponseSource.includes('user.role === "partner" && await canManagePartnerAppointment(user, row)') && rescheduleResponseSource.includes('row.reschedule_requested_by === "patient"') && rescheduleResponseSource.includes('row.reschedule_recipient_user_id === L.specialist?.user_id'), "Approved salon owners and managers may respond on behalf of the specialist only to patient-originated reschedule requests");
assert.ok(rescheduleResponseSource.includes('p_actor_user_id: row.reschedule_recipient_user_id') && rescheduleResponseSource.includes('.eq("reschedule_recipient_user_id", row.reschedule_recipient_user_id)'), "Manager reschedule responses preserve the original recipient guard in the atomic RPC and conditional rejection update");
const staffAppointmentsApi = apiSource.slice(apiSource.indexOf('case "GET /staff/appointments":'), apiSource.indexOf('case "GET /staff/schedule":'));
assert.ok(staffAppointmentsApi.includes("partnerAppointmentSpecialistIds(user)") && staffAppointmentsApi.includes('user.role === "partner" ? uuid(q.get("specialist_id"))'), "Salon managers can filter historical bookings after a specialist is removed without gaining access to the specialist's profile or schedule");

assert.ok(staffAppointmentsApi.includes('user.role === "partner" && r.reschedule_requested_by === "patient" && partnerAllowedIds.includes(r.specialist_id)'), "Partner owners and managers see patient-originated reschedule requests for specialists they manage");



const appointmentAccessHelper = apiSource.slice(apiSource.indexOf("async function canManagePartnerAppointment"), apiSource.indexOf("async function targetSpecialistId"));
assert.ok(appointmentAccessHelper.includes("appointment.partner_profile_id") && appointmentAccessHelper.includes('member_role", ["owner", "manager"]') && appointmentAccessHelper.includes('status", "active"') && appointmentAccessHelper.includes('status", "approved"') && appointmentAccessHelper.includes("canManagePartnerSpecialist(user, appointment.specialist_id)"), "Salon owners and managers retain access to their persisted bookings after a specialist leaves the active team, while legacy bookings use the active-team fallback");
const appointmentSpecialistIdsHelper = apiSource.slice(apiSource.indexOf("async function partnerAppointmentSpecialistIds"), apiSource.indexOf("async function targetSpecialistId"));
assert.ok(appointmentSpecialistIdsHelper.includes('from("appointments")') && appointmentSpecialistIdsHelper.includes('in("partner_profile_id", approvedIds)') && appointmentSpecialistIdsHelper.includes("range(offset, offset + pageSize - 1)"), "Salon staff appointment lists include historical bookings for specialists who have since left the team");
const patientReviewApi = apiSource.slice(apiSource.indexOf('case "POST /patient-reviews":'), apiSource.indexOf('case "POST /admin/review/delete":'));
assert.ok(patientReviewApi.includes("partner_profile_id") && patientReviewApi.includes("canManagePartnerAppointment(user, appointment)"), "Salon managers retain permission to review patients for their existing bookings after the specialist leaves the team");

const approvedPartnerProfileGuard = apiSource.slice(apiSource.indexOf("async function requireApprovedPartnerProfile"), apiSource.indexOf("async function requireSalonManager"));
assert.ok(approvedPartnerProfileGuard.includes('data.status !== "approved"') && approvedPartnerProfileGuard.includes("expectedType"), "Partner management uses a shared server-side approved-profile guard");
const salonManagerGuard = apiSource.slice(apiSource.indexOf("async function requireSalonManager"), apiSource.indexOf("async function requireBrandManager"));
const brandManagerGuard = apiSource.slice(apiSource.indexOf("async function requireBrandManager"), apiSource.indexOf("async function validateSalonSpecialists"));
assert.ok(salonManagerGuard.includes('profile?.status !== "approved"'), "Salon service management is restricted to approved salons");
assert.ok(brandManagerGuard.includes('profile?.status !== "approved"'), "Brand catalog management is restricted to approved brands");
for (const route of [
  'case "GET /partner/team":',
  'case "POST /partner/invitations":',
  'case "POST /partner/invitations/revoke":',
  'case "POST /partner/team/specialists/cancel-invite":',
  'case "POST /partner/team/specialists/remove":',
  'case "POST /partner/team/role":',
  'case "POST /partner/team/remove":',
  'case "POST /partner/referrals/rotate":',
]) {
  const routeStart = apiSource.indexOf(route);
  const nextRoute = apiSource.indexOf('case "', routeStart + route.length);
  const routeBody = apiSource.slice(routeStart, nextRoute < 0 ? apiSource.length : nextRoute);
  assert.ok(routeBody.includes("requireApprovedPartnerProfile"), route + " must reject unapproved or suspended partner profiles");
}
const partnerTeamRoleAction = partnerModule.slice(partnerModule.indexOf("else if(action==='member-role')"), partnerModule.indexOf("else if(action==='copy-link')"));
assert.ok(partnerTeamRoleAction.includes("await load();") && !partnerTeamRoleAction.includes("await loadTeam(profileId);"), "Changing or removing a salon team member refreshes the full partner team access list");
const specialistRemovalApi = apiSource.slice(apiSource.indexOf('case "POST /partner/team/specialists/remove":'), apiSource.indexOf('case "POST /partner/team/role":'));
assert.ok(specialistRemovalApi.includes('access.member_role === "manager" && (!member || member.member_role !== "member")') && specialistRemovalApi.indexOf("memberError") < specialistRemovalApi.indexOf('update({ status: "removed"'), "Managers can unlink only ordinary team-member specialists and cannot remove an owner or another manager");
assert.ok(partnerModule.includes("const teamMember=(team.members||[]).find(member=>member.user_id===u.id)") && partnerModule.includes("team.my_role==='manager'&&teamMember?.member_role==='member'"), "Partner cabinet hides the specialist unlink action from managers for owners, managers and unknown-role profiles");
const partnerSpecialistRemovalAction = partnerModule.slice(partnerModule.indexOf("else if(action==='remove-specialist')"), partnerModule.indexOf("else if(action==='accept')"));
assert.ok(partnerSpecialistRemovalAction.includes("await load();") && !partnerSpecialistRemovalAction.includes("await loadTeam(profileId);"), "Unlinking a specialist refreshes the shared team selector and removes stale schedule access from the UI");

assert.ok(partnerModule.includes("data-specialist-price") && partnerModule.includes("data-specialist-duration") && partnerModule.includes("values.specialist_overrides"), "Salon service editor exposes optional per-specialist price and duration overrides and submits them only for assigned specialists");
const availabilityLoader = apiSource.slice(apiSource.indexOf("async function loadAvailability("), apiSource.indexOf("function slotsFor("));
assert.ok(availabilityLoader.includes("for (const result of [sch, ovr, ovrBlocks, apps])") && availabilityLoader.includes("throw dbError(result.error)"), "Booking availability reports database failures instead of silently treating failed schedule queries as empty availability");
const bookingPairLoader = apiSource.slice(apiSource.indexOf("async function loadPair("), apiSource.indexOf("// ---------- enrich appointment rows ----------"));
assert.ok(bookingPairLoader.includes("for (const result of [sp, sv])") && bookingPairLoader.includes("throw dbError(result.error)"), "Booking service and specialist lookup failures are distinguished from missing records");
const appointmentCreateApi = apiSource.slice(apiSource.indexOf('case "POST /appointments":'), apiSource.indexOf('case "GET /chat":'));
assert.ok(appointmentCreateApi.includes("pendingCountError") && appointmentCreateApi.includes("if (pendingCountError) throw dbError(pendingCountError)"), "Booking creation fails closed when the pending-appointment limit cannot be checked");
assert.ok(appointmentCreateApi.includes("appointment created but patient profile update failed") && !appointmentCreateApi.includes("if (accountUpdateError) throw dbError(accountUpdateError)"), "A secondary profile update failure cannot report a committed booking as failed and prompt duplicate retries");
const salonNotificationHelper = apiSource.slice(apiSource.indexOf("async function notifySalonTeamForAppointment"), apiSource.indexOf("async function requireApprovedTrainingCenter"));
assert.ok(appointmentCreateApi.includes("p_partner_profile_id: body.salon_profile_id ? uuid(body.salon_profile_id) : null"), "Salon booking creation passes the selected salon profile into the atomic appointment RPC");
assert.ok(salonNotificationHelper.includes("appointment.partner_profile_id") && salonNotificationHelper.includes("legacy salon appointment assignment lookup failed") && salonNotificationHelper.includes("profileIds.length !== 1"), "Salon notifications use the appointment's persisted salon identity and never broadcast ambiguous legacy bookings to multiple salons");
assert.ok(salonAppointmentMigration.includes("add column if not exists partner_profile_id uuid") && salonAppointmentMigration.includes("p_partner_profile_id uuid default null") && salonAppointmentMigration.includes("grant execute") && salonAppointmentMigration.includes("to service_role"), "Salon appointment migration persists the salon, extends the atomic booking RPC and keeps execution restricted to service_role");

const salonServiceOverridesApi = apiSource.slice(apiSource.indexOf('case "POST /partner/salon/service":'), apiSource.indexOf('case "GET /partner/invitations":'));
assert.ok(salonServiceOverridesApi.includes("specialistOverrides") && salonServiceOverridesApi.includes("custom_price: specialistOverrides.get(specialistId)?.custom_price ?? null") && salonServiceOverridesApi.includes("custom_duration_minutes: specialistOverrides.get(specialistId)?.custom_duration_minutes ?? null") && salonServiceOverridesApi.includes("if (!ids.includes(specialistId))"), "Salon service API validates and stores per-specialist price and duration without allowing overrides for unassigned specialists");

const supportReplyApi = apiSource.slice(apiSource.indexOf('case "POST /admin/support/reply":'), apiSource.indexOf('// ----- admin -----'));
assert.ok(supportReplyApi.includes('notification_type:"support_ticket_reply"') && supportReplyApi.includes('recipient_user_id:previous.user_id') && supportReplyApi.includes('sendTrackedTelegramNotification(noticeId,previous.user_id') && supportReplyApi.includes('reply!==previous.admin_reply'), "Admin and moderator support replies notify the ticket author in-app and through tracked Telegram delivery without resending unchanged replies");

const adminRouteCases = [...apiSource.matchAll(/case "(?:GET|POST|PUT|PATCH|DELETE) (\/admin\/[^"]+)": \{/g)];
const moderatorAdminRoutes = [];
for (const routeMatch of adminRouteCases) {
  const routeStart = routeMatch.index + routeMatch[0].length;
  const nextRoute = apiSource.indexOf('case "', routeStart);
  const routeBody = apiSource.slice(routeStart, nextRoute < 0 ? apiSource.length : nextRoute);
  const guard = routeBody.match(/need\(user,\s*\[([^\]]+)\]\)/);
  assert.ok(guard, "Admin endpoint " + routeMatch[1] + " must declare an explicit role guard");
  if (guard[1].includes('"moderator"')) moderatorAdminRoutes.push(routeMatch[1]);
}
assert.deepEqual(moderatorAdminRoutes.sort(), ["/admin/partner-application/review", "/admin/partner-applications", "/admin/support", "/admin/support/reply"].sort(), "Moderators are limited to partner application review and support; all other admin endpoints remain admin-only");
assert.ok(js.includes("moderator:[['moderation'") && !/moderator:\[[^\]]*\['admin'/.test(js), "Moderator navigation exposes moderation/support but never the administrator panel");
assert.ok(js.includes("profile.status==='approved'") && navigationActionsModule.includes("profile.status==='approved'") && partnerModule.includes("Кабінет навчального центру стане доступним після схвалення"), "Training-center navigation and entry actions are shown only after partner profile approval");
