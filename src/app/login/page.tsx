"use client";

import Link from "next/link";
import { useState } from "react";
import { createClient } from "@/lib/supabase/client";

export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "sent" | "error">("idle");
  const [error, setError] = useState("");

  async function send(e: React.FormEvent) {
    e.preventDefault();
    setState("sending");
    const { error } = await createClient().auth.signInWithOtp({
      email,
      options: { emailRedirectTo: `${window.location.origin}/auth/callback` },
    });
    if (error) {
      setError(error.message);
      setState("error");
    } else setState("sent");
  }

  return (
    <main className="wrap narrow">
      <nav className="nav">
        <Link href="/" className="brand"><span className="dot" />Shutter time tracker</Link>
      </nav>
      <section className="card">
        <h1 className="h2">Sign in</h1>
        {state === "sent" ? (
          <p>Check your inbox: we sent a sign-in link to <b>{email}</b>. You can close this tab.</p>
        ) : (
          <form onSubmit={send} className="stackform">
            <label htmlFor="email" className="note">Email</label>
            <input id="email" type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
            <button type="submit" className="primary" disabled={state === "sending"}>{state === "sending" ? "Sending…" : "Email me a sign-in link"}</button>
            {state === "error" && <p className="msg err">{error}</p>}
            <p className="note">No password needed. New here? The same link creates your account.</p>
          </form>
        )}
      </section>
    </main>
  );
}
