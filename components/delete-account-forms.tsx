"use client";

import { useRef, useState, type FormEvent } from "react";

import { getMessages, type Locale } from "@/lib/i18n";

/** The email box on /legal/delete-account: asks for a confirmation link. */
export function DeleteAccountRequestForm({ locale }: { locale: Locale }) {
  const copy = getMessages(locale).accountDeletion;
  const [email, setEmail] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "sent" | "failed">("idle");
  const busy = useRef(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy.current) return;
    busy.current = true;
    setState("sending");
    try {
      const response = await fetch("/api/account-deletion/request", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      setState(response.ok ? "sent" : "failed");
    } catch {
      setState("failed");
    } finally {
      busy.current = false;
    }
  }

  return (
    <form onSubmit={submit} className="mt-3 space-y-3">
      <label className="block">
        <span className="label">{copy.emailLabel}</span>
        <input
          type="email"
          required
          autoComplete="email"
          className="input w-full max-w-sm"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
        />
      </label>
      <button className="btn-primary" disabled={state === "sending"} aria-busy={state === "sending"}>
        {state === "sending" ? copy.sending : copy.send}
      </button>
      {state === "sent" ? <p className="text-[13px] text-emerald-700">{copy.sent}</p> : null}
      {state === "failed" ? <p className="text-[13px] text-red-600">{copy.sendFailed}</p> : null}
    </form>
  );
}

/** The one button on the confirmation page: files the deletion request. */
export function DeleteAccountConfirmButton({ token, locale }: { token: string; locale: Locale }) {
  const copy = getMessages(locale).accountDeletion;
  const [state, setState] = useState<"idle" | "working" | "done">("idle");
  const [error, setError] = useState<string | null>(null);
  const busy = useRef(false);

  async function confirm() {
    if (busy.current) return;
    busy.current = true;
    setState("working");
    setError(null);
    try {
      const response = await fetch("/api/account-deletion/confirm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token }),
      });
      if (response.ok) {
        setState("done");
        return;
      }
      const data = (await response.json().catch(() => null)) as { error?: string } | null;
      setError(data?.error === "BAD_TOKEN" ? copy.confirmBad : copy.confirmFailed);
    } catch {
      setError(copy.confirmFailed);
    } finally {
      busy.current = false;
    }
    setState("idle");
  }

  if (state === "done") return <p className="text-[13px] text-emerald-700">{copy.confirmDone}</p>;
  return (
    <div>
      <button
        type="button"
        className="btn-primary w-full bg-red-600 hover:bg-red-700"
        onClick={() => void confirm()}
        disabled={state === "working"}
        aria-busy={state === "working"}
      >
        {state === "working" ? copy.confirmWorking : copy.confirmButton}
      </button>
      {error ? <p className="mt-3 text-[13px] text-red-600">{error}</p> : null}
    </div>
  );
}
