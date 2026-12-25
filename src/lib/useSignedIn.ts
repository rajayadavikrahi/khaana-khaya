import { useEffect, useState } from "react";

/**
 * Whether someone is already signed in, without loading the auth library.
 * null while checking. Used so a signed-in visitor sees "Dashboard", not "Sign in".
 */
export function useSignedIn(): boolean | null {
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  useEffect(() => {
    let alive = true;
    void fetch("/api/auth/get-session", { credentials: "same-origin" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j: unknown) => {
        if (alive) setSignedIn(Boolean(j && typeof j === "object" && "user" in j && (j as { user: unknown }).user));
      })
      .catch(() => alive && setSignedIn(false));
    return () => {
      alive = false;
    };
  }, []);
  return signedIn;
}
