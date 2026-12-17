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

The static app currently exits early unless Telegram WebApp initData exists. The API currently accepts only Telegram initData, verifies its HMAC and resolves `public.users` by `telegram_id`. The initial users schema requires a Telegram ID. All application data access is performed by the service-role Edge Function.

## Phased implementation

1. **Schema foundation (this branch):** make Telegram ID nullable for future browser-only accounts; add unique Supabase Auth identity link, verified email metadata, and case-insensitive unique email index. Existing Telegram rows are unchanged.
2. **API authentication:** add a second server-side auth path for Supabase bearer tokens; resolve the linked application profile; preserve Telegram auth as-is; ensure rate limits and audit logging work when Telegram ID is null.
3. **Account linking:** add an explicit authenticated link flow for existing Telegram users. No email-based account takeover or duplicate profile creation.
4. **Browser UI:** add sign-in, sign-up, email verification, password reset and sign-out screens. Keep Telegram launch behavior unchanged.
5. **Regression tests:** cover Telegram auth, browser auth, unverified email rejection, role preservation, duplicate identity rejection, and all three roles.
6. **Review and rollout:** review the branch diff and tests, then request explicit approval before merging, applying migrations, deploying functions, or changing Cloudflare production.

## Rollout note

The schema migration is additive and is not sufficient by itself to enable browser sign-in. Do not apply it to the live Supabase project until the API and UI changes are complete and reviewed.
