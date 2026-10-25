import { createServerClient } from "@supabase/ssr";

// Signs the smoke-test user in exactly like the app does, collecting the
// session cookies @supabase/ssr writes (same names, encoding and chunking), so
// scripts can request signed-in pages with a real Cookie header.
//
// Credentials come from .env.local: SMOKE_TEST_EMAIL / SMOKE_TEST_PASSWORD.

export function smokeCredentials() {
  const email = process.env.SMOKE_TEST_EMAIL;
  const password = process.env.SMOKE_TEST_PASSWORD;
  if (!email || !password) {
    throw new Error("Set SMOKE_TEST_EMAIL and SMOKE_TEST_PASSWORD in .env.local (run `npm run smoke:seed` once).");
  }
  return { email, password };
}

function cookieClient(jar: Map<string, string>) {
  return createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    cookies: {
      getAll: () => [...jar].map(([name, value]) => ({ name, value })),
      setAll: (cookies) => {
        for (const { name, value } of cookies) {
          if (value) jar.set(name, value);
          else jar.delete(name);
        }
      },
    },
  });
}

/** Signs in (creating the account the first time) and returns the user id and a Cookie header. */
export async function signInSmokeUser({ createIfMissing = false } = {}) {
  const { email, password } = smokeCredentials();
  const jar = new Map<string, string>();
  const supabase = cookieClient(jar);

  let { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error?.code === "invalid_credentials" && createIfMissing) {
    const signUp = await supabase.auth.signUp({ email, password });
    if (signUp.error) throw signUp.error;
    if (!signUp.data.session) {
      throw new Error('Supabase requires email confirmation. Turn off "Confirm email" or confirm the test account.');
    }
    ({ data, error } = await supabase.auth.signInWithPassword({ email, password }));
  }
  if (error || !data.user) throw error ?? new Error("Sign-in failed");

  const cookie = [...jar].map(([name, value]) => `${name}=${value}`).join("; ");
  return { userId: data.user.id, cookie };
}
