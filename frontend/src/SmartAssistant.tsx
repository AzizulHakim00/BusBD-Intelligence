import { FormEvent, useEffect, useRef, useState } from "react";
import { api } from "./api";
import type { User } from "./types";

type Action = {
  token: string;
  category: string;
  message: string;
  expiresAt: string;
};
type Message = {
  role: "user" | "assistant";
  content: string;
  tools?: Array<{ name: string; checkedAt: string }>;
  actions?: Action[];
};
export default function SmartAssistant({ user }: { user: User | null }) {
  const [open, setOpen] = useState(false),
    [messages, setMessages] = useState<Message[]>([]),
    [text, setText] = useState(""),
    [session, setSession] = useState<string>(),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const [enabled, setEnabled] = useState<boolean | null>(null),
    [submitted, setSubmitted] = useState<string[]>([]);
  const input = useRef<HTMLInputElement>(null),
    end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    setMessages([]);
    setSession(undefined);
    setSubmitted([]);
  }, [user?.id]);
  useEffect(() => {
    if (!open) return;
    let active = true;
    api
      .assistantStatus()
      .then((s) => {
        if (active) setEnabled(s.enabled);
      })
      .catch(() => {
        if (active) setEnabled(false);
      });
    input.current?.focus();
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", escape);
    return () => {
      active = false;
      window.removeEventListener("keydown", escape);
    };
  }, [open]);
  useEffect(
    () => end.current?.scrollIntoView({ behavior: "smooth", block: "nearest" }),
    [messages, busy],
  );
  const send = async (e?: FormEvent, prompt?: string) => {
    e?.preventDefault();
    const value = (prompt || text).trim();
    if (!value || busy || !enabled) return;
    setText("");
    setError("");
    setBusy(true);
    setMessages((old) => [...old, { role: "user", content: value }]);
    try {
      const result = await api.chat(value, session);
      setSession(result.sessionId);
      setMessages((old) => [
        ...old,
        {
          role: "assistant",
          content: result.reply,
          tools: result.toolsUsed,
          actions: result.actions,
        },
      ]);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
      input.current?.focus();
    }
  };
  const confirm = async (action: Action) => {
    setBusy(true);
    setError("");
    try {
      await api.confirmAction(action.token);
      setSubmitted((old) => [...old, action.token]);
      setMessages((old) => [
        ...old,
        {
          role: "assistant",
          content:
            "Your support case has been submitted. You can follow up through Support.",
        },
      ]);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <button
        className="smart-launcher"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-controls="smart-assistant"
      >
        <span aria-hidden="true">✦</span> Ask BusBD
      </button>
      {open && (
        <aside
          id="smart-assistant"
          className="smart-panel"
          role="dialog"
          aria-label="BusBD AI assistant"
        >
          <header>
            <div>
              <span className="eyebrow">Your travel companion</span>
              <h2>Ask BusBD</h2>
            </div>
            <button aria-label="Close assistant" onClick={() => setOpen(false)}>
              ×
            </button>
          </header>
          <div className="smart-conversation" aria-live="polite">
            {!messages.length && (
              <div className="smart-welcome">
                <span>✦</span>
                <h3>Where are you heading?</h3>
                <p>
                  Ask in English or বাংলা. I can search departures, check seats
                  and help with your journeys.
                </p>
                <div className="smart-suggestions">
                  {[
                    "What is the cancellation policy?",
                    "Find Dhaka to Sylhet trips tomorrow",
                    "Show my bookings",
                  ].map((prompt) => (
                    <button
                      disabled={!enabled || busy}
                      key={prompt}
                      onClick={() => send(undefined, prompt)}
                    >
                      {prompt} →
                    </button>
                  ))}
                </div>
              </div>
            )}
            {messages.map((m, i) => (
              <article key={i} className={`smart-message ${m.role}`}>
                <small>{m.role === "user" ? "You" : "BusBD"}</small>
                <p>{m.content}</p>
                {!!m.tools?.length && (
                  <details>
                    <summary>
                      Checked {m.tools.length} data source
                      {m.tools.length > 1 ? "s" : ""}
                    </summary>
                    {m.tools.map((t, j) => (
                      <small key={j}>
                        {t.name.replaceAll("_", " ")} ·{" "}
                        {new Date(t.checkedAt).toLocaleTimeString()}
                      </small>
                    ))}
                  </details>
                )}
                {m.actions?.map((a) => (
                  <div className="smart-action" key={a.token}>
                    <strong>Review support case</strong>
                    <span>{a.category}</span>
                    <p>{a.message}</p>
                    <button
                      disabled={
                        busy ||
                        submitted.includes(a.token) ||
                        Date.parse(a.expiresAt) < Date.now()
                      }
                      onClick={() => confirm(a)}
                    >
                      {submitted.includes(a.token)
                        ? "Submitted"
                        : "Confirm and submit case"}
                    </button>
                    <small>
                      Expires in 10 minutes. Nothing is submitted until you
                      confirm.
                    </small>
                  </div>
                ))}
              </article>
            ))}
            {busy && (
              <p role="status" className="smart-thinking">
                Checking BusBD data…
              </p>
            )}
            {error && (
              <div role="alert" className="platform-error">
                {error}
              </div>
            )}
            {enabled === false && (
              <p className="platform-error">
                The assistant is currently unavailable. Search, booking and
                support remain available.
              </p>
            )}
            <div ref={end} />
          </div>
          <form onSubmit={send}>
            <label className="sr-only" htmlFor="smart-question">
              Your question
            </label>
            <input
              ref={input}
              id="smart-question"
              maxLength={2000}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Ask about your journey…"
              disabled={busy || !enabled}
            />
            <button
              disabled={!text.trim() || busy || !enabled}
              aria-label="Send message"
            >
              ↑
            </button>
          </form>
          <footer>
            AI can make mistakes. Confirm important details in your ticket.
            Payments are demo simulations.
          </footer>
        </aside>
      )}
    </>
  );
}
