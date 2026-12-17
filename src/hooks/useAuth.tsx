"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { backendEnabled, getSupabase } from "@/lib/supabase/client";
import { fetchProfile, updateDisplayName } from "@/lib/supabase/api";
import { DisplayNamePrompt } from "@/components/modals/DisplayNamePrompt";

export type AuthState =
  | { status: "disabled" }
  | { status: "loading" }
  | { status: "signed-out" }
  /** nameChosen is null until the profile has loaded; false means the player should be asked for a name. */
  | { status: "signed-in"; userId: string; displayName: string | null; nameChosen: boolean | null };

interface AuthValue {
  auth: AuthState;
  signIn: () => void;
  signOut: () => void;
  /** Returns an error message, or null on success. */
  rename: (name: string) => Promise<string | null>;
}

const AuthContext = createContext<AuthValue | null>(null);

/**
 * Optional Google sign-in via Supabase Auth. Guests never need it; it's only used to post Daily
 * scores and appear on leaderboards. The SDK loads after hydration, off the gameplay path.
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [auth, setAuth] = useState<AuthState>(backendEnabled ? { status: "loading" } : { status: "disabled" });

  useEffect(() => {
    const pending = getSupabase();
    if (!pending) return;
    let cancelled = false;
    let unsubscribe = () => {};
    void pending.then((client) => {
      if (cancelled) return;
      const { data } = client.auth.onAuthStateChange((_event, session) => {
        const userId = session?.user.id;
        if (!userId) {
          setAuth({ status: "signed-out" });
          return;
        }
        setAuth((prev) => (prev.status === "signed-in" && prev.userId === userId ? prev : { status: "signed-in", userId, displayName: null, nameChosen: null }));
        // Don't await Supabase calls inside the auth callback (it can deadlock the SDK); defer instead.
        setTimeout(() => {
          void fetchProfile(client, userId).then((profile) => {
            if (cancelled || !profile) return;
            setAuth((prev) => (prev.status === "signed-in" && prev.userId === userId ? { ...prev, ...profile } : prev));
          });
        }, 0);
        // Drop the one-time OAuth code from the address bar after the redirect back.
        const url = new URL(window.location.href);
        if (url.searchParams.has("code")) {
          url.searchParams.delete("code");
          window.history.replaceState(null, "", url.toString());
        }
      });
      unsubscribe = () => data.subscription.unsubscribe();
    });
    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, []);

  const signIn = useCallback(() => {
    void getSupabase()?.then((client) =>
      client.auth.signInWithOAuth({ provider: "google", options: { redirectTo: window.location.href.split("#")[0] } }),
    );
  }, []);

  const signOut = useCallback(() => {
    void getSupabase()?.then((client) => client.auth.signOut());
  }, []);

  const rename = useCallback(
    async (name: string) => {
      const pending = getSupabase();
      if (!pending || auth.status !== "signed-in") return "Sign in first.";
      const err = await updateDisplayName(await pending, auth.userId, name);
      if (!err) setAuth((prev) => (prev.status === "signed-in" ? { ...prev, displayName: name.trim(), nameChosen: true } : prev));
      return err;
    },
    [auth],
  );

  const value = useMemo(() => ({ auth, signIn, signOut, rename }), [auth, signIn, signOut, rename]);
  return (
    <AuthContext.Provider value={value}>
      {children}
      <DisplayNamePrompt />
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
