import { assertEquals, assertRejects } from "jsr:@std/assert";
import {
  linkTelegramProfile,
  verifyBrowserSession,
  verifyConfirmedAuthUser,
} from "../supabase/functions/api/browser-auth.ts";

const fail = (status: number, message: string): never => {
  throw Object.assign(new Error(message), { status });
};

function mockClient(options: {
  profile?: Record<string, unknown> | null;
  alreadyLinked?: Record<string, unknown> | null;
  updateError?: { code?: string } | null;
} = {}) {
  const updates: Record<string, unknown>[] = [];
  const profile = options.profile ?? {
    id: "profile-1", auth_user_id: null, email: null,
    full_name: "Олена", role: "specialist", telegram_id: 123,
  };
  const client = {
    updates,
    from(table: string) {
      if (table !== "users") throw new Error("Unexpected table");
      let mode = "select";
      let filters: Record<string, unknown> = {};
      return {
        select() { return this; },
        update(values: Record<string, unknown>) { mode = "update"; updates.push(values); return this; },
        eq(key: string, value: unknown) { filters[key] = value; return this; },
        async single() {
          if (mode === "update") {
            if (options.updateError) return { data: null, error: options.updateError };
            return { data: { ...profile, ...updates.at(-1) }, error: null };
          }
          return { data: profile, error: null };
        },
        async maybeSingle() {
          return { data: options.alreadyLinked ?? null, error: null };
        },
      };
    },
  };
  return client;
}

Deno.test("rejects a browser Auth identity until its email is confirmed", async () => {
  const client = { auth: { getUser: async () => ({
    data: { user: { id: "auth-1", email: "person@example.com", email_confirmed_at: null } },
    error: null,
  }) } };
  await assertRejects(
    () => verifyConfirmedAuthUser(client, "token", fail),
    Error,
    "Підтвердіть електронну пошту",
  );
});

Deno.test("browser session resolves only a linked application profile", async () => {
  const client = {
    auth: { getUser: async () => ({
      data: { user: { id: "auth-2", email: "person@example.com", email_confirmed_at: "2026-12-17T00:00:00Z" } },
      error: null,
    }) },
    from: () => ({
      select() { return this; },
      eq() { return this; },
      maybeSingle: async () => ({ data: null, error: null }),
    }),
  };
  await assertRejects(
    () => verifyBrowserSession(client, "token", fail),
    Error,
    "не повʼязаний із профілем",
  );
});

Deno.test("linking keeps the existing profile role and stores only verified identity fields", async () => {
  const client = mockClient();
  const result = await linkTelegramProfile(
    client,
    { id: "profile-1", telegram_id: 123 },
    { id: "auth-1", email: " Person@Example.com ", email_confirmed_at: "2026-12-17T00:00:00Z" },
    fail,
  );
  assertEquals(result.profile.role, "specialist");
  assertEquals(result.email, "person@example.com");
  assertEquals(client.updates, [{
    auth_user_id: "auth-1",
    email: "person@example.com",
    email_verified_at: "2026-12-17T00:00:00Z",
  }]);
});

Deno.test("rejects an Auth identity already linked to another profile", async () => {
  const client = mockClient({ alreadyLinked: { id: "different-profile" } });
  await assertRejects(
    () => linkTelegramProfile(
      client,
      { id: "profile-1", telegram_id: 123 },
      { id: "auth-1", email: "person@example.com", email_confirmed_at: "2026-12-17T00:00:00Z" },
      fail,
    ),
    Error,
    "уже привʼязано до іншого профілю",
  );
  assertEquals(client.updates.length, 0);
});

Deno.test("maps a database email uniqueness conflict to a safe conflict response", async () => {
  const client = mockClient({ updateError: { code: "23505" } });
  await assertRejects(
    () => linkTelegramProfile(
      client,
      { id: "profile-1", telegram_id: 123 },
      { id: "auth-1", email: "person@example.com", email_confirmed_at: "2026-12-17T00:00:00Z" },
      fail,
    ),
    Error,
    "пошта вже використовується",
  );
});
