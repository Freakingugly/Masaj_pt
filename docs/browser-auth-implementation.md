# Browser authentication implementation plan

## Scope

Add a second sign-in method (verified email + password) while preserving Telegram Mini App authentication and the existing single application profile per person.

## Safety rules

- Keep Telegram initData HMAC validation intact.
- Browser requests must carry a Supabase Auth access token; validate it server-side with Supabase Auth before resolving an application user.
- Never accept role, profile ID, Telegram ID, or email ownership from browser request bodies as proof of identity.
- Only verified Supabase Auth email addresses may be attached to application profiles.
- Link a Telegram profile to an email identity only after the person is authenticated as that Telegram user and has completed Supabase email verification. Never auto-link solely by matching email text.
- Preserve existing application roles and specialist relationships; role assignment remains admin-only.
- Do not deploy database migrations or Edge Functions to production as part of this branch.

## Current architecture

The production app on `main` still requires Telegram initData. This branch adds a browser login screen and an alternate server-side Supabase bearer-token path. The users schema migration is not yet applied to the live database. All application data access continues through the service-role Edge Function.

## Phased implementation

1. **Schema foundation (this branch):** make Telegram ID nullable for future browser-only accounts; add unique Supabase Auth identity link, verified email metadata, and case-insensitive unique email index. Existing Telegram rows are unchanged.
2. **API authentication (in progress):** the Edge Function accepts a Supabase bearer token only after server-side `auth.getUser` validation and email confirmation; it resolves only an already linked application profile. Telegram auth remains available.
3. **Account linking (server endpoint added):** `POST /auth/link` requires BOTH a valid Telegram `initData` header and a confirmed Supabase bearer session in the same request. It links only the Telegram profile authenticated in that request, rejects conflicting links and duplicate identities, records verified email metadata, applies API rate limits, and writes an audit event. It never links by matching email alone.
4. **Browser UI (implemented in this branch):** direct browser visits show email/password sign-in, registration, and password reset. After sign-in, the app loads the existing linked profile; the browser shell includes the booking step action. Telegram users get an email-linking panel with sign-up, sign-in, password reset and explicit linking. Sign-out is available in browser mode and from the linked session panel. Unlinked browser accounts are not granted an application profile; they must be linked from the authenticated Telegram session.
5. **Regression tests (expanded):** GitHub Actions covers JavaScript syntax, existing schedule/Telegram tests, structural checks for browser auth and dual-credential linking, Deno type-checking of the isolated browser-auth module, and unit tests for unverified-email rejection, unlinked-profile rejection, preserving the existing role during linking, duplicate identity rejection, and database email uniqueness conflicts. Still required: a live Telegram initData integration test, role-matrix tests for patient/specialist/admin, full Edge Function type-checking (the existing API file currently has unrelated legacy type errors), and real browser/Telegram end-to-end tests.
6. **Review and rollout:** review the branch diff and tests, then request explicit approval before merging, applying migrations, deploying functions, or changing Cloudflare production.

## Rollout note

Before enabling sign-up, configure Supabase Auth to require email confirmation and add the Cloudflare Pages origin (`https://masaj-pt.pages.dev`) to the allowed redirect URLs. The schema migration is additive and is not sufficient by itself to enable browser sign-in. Do not apply it to the live Supabase project until the API and UI changes are complete and reviewed.
