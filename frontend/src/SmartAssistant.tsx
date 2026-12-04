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
  policy?: {
    earlyMinimumHours: number;
    earlyRefundPercent: number;
    lateMinimumHours: number;
    lateRefundPercent: number;
    cutoffHours: number;
  };
};

function AssistantText({ content }: { content: string }) {
  return (
    <p>
      {content
        .split(/(\*\*[^*\n]+\*\*)/g)
        .map((part, index) =>
          part.startsWith("**") && part.endsWith("**") ? (
            <strong key={index}>{part.slice(2, -2)}</strong>
          ) : (
            part
          ),
        )}
    </p>
  );
}

export default function SmartAssistant({ user }: { user: User | null }) {
  const [open, setOpen] = useState(false),
    [messages, setMessages] = useState<Message[]>([]),
    [text, setText] = useState(""),
    [session, setSession] = useState<string>(),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  useEffect(() => { const close = () => setOpen(false); window.addEventListener('busbd:close-overlays', close); return () => window.removeEventListener('busbd:close-overlays', close) }, []);
  const [enabled, setEnabled] = useState<boolean | null>(null),
    [submitted, setSubmitted] = useState<string[]>([]);
  const input = useRef<HTMLInputElement>(null),
    conversation = useRef<HTMLDivElement>(null);
  useEffect(() => { const show = () => setOpen(true); window.addEventListener('busbd:open-assistant', show); return () => window.removeEventListener('busbd:open-assistant', show); }, []);
  const pending = useRef<AbortController | null>(null);
  const lastQuestion = useRef("");
  useEffect(
    () => () => {
      pending.current?.abort();
    },
    [],
  );
  useEffect(() => {
    pending.current?.abort();
    pending.current = null;
    setBusy(false);
    setError("");
    setText("");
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
  useEffect(() => {
    if (!open || !conversation.current) return;
    void conversation.current.scrollTo({
      top: conversation.current.scrollHeight,
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
        ? "instant"
        : "smooth",
    });
  }, [messages, busy, error, open]);
  const send = async (e?: FormEvent, prompt?: string) => {
    e?.preventDefault();
    const value = (prompt || text).trim();
    if (!value || busy || !enabled) return;
    const controller = new AbortController();
    pending.current = controller;
    lastQuestion.current = value;
    setText("");
    setError("");
    setBusy(true);
    setMessages((old) =>
      old.at(-1)?.role === "user" && old.at(-1)?.content === value
        ? old
        : [...old, { role: "user", content: value }],
    );
    try {
      const result = await api.chat(value, session, controller.signal);
      if (controller.signal.aborted) return;
      if (!result || typeof result.reply !== "string" || !result.reply.trim())
        throw new Error(
          "The assistant returned an incomplete reply. Please try again.",
        );
      const tools = Array.isArray(result.toolsUsed)
        ? result.toolsUsed.filter(
            (tool: any) =>
              tool &&
              typeof tool.name === "string" &&
              typeof tool.checkedAt === "string",
          )
        : [];
      const actions = Array.isArray(result.actions)
        ? result.actions.filter(
            (action: any) =>
              action &&
              ["token", "category", "message", "expiresAt"].every(
                (key) => typeof action[key] === "string",
              ) &&
              Number.isFinite(Date.parse(action.expiresAt)),
          )
        : [];
      const policy =
        result.policy &&
        [
          "earlyMinimumHours",
          "earlyRefundPercent",
          "lateMinimumHours",
          "lateRefundPercent",
          "cutoffHours",
        ].every((key) => Number.isFinite(result.policy[key]))
          ? result.policy
          : undefined;
      setSession(
        typeof result.sessionId === "string" ? result.sessionId : undefined,
      );
      setMessages((old) => [
        ...old,
        {
          role: "assistant",
          content: result.reply,
          tools,
          actions,
          policy,
        },
      ]);
    } catch (e) {
      if (!controller.signal.aborted) {
        setError((e as Error).message);
        setText(value);
      }
    } finally {
      if (pending.current === controller) {
        pending.current = null;
        setBusy(false);
        input.current?.focus();
      }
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
          <div
            ref={conversation}
            className="smart-conversation"
            aria-live="polite"
          >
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
                {m.policy && (
                  <section className="smart-policy">
                    <strong>Current cancellation rules</strong>
                    <span>
                      {m.policy.earlyMinimumHours}+ hours before departure:{" "}
                      {m.policy.earlyRefundPercent}% refund.
                    </span>
                    <span>
                      {m.policy.lateMinimumHours}–{m.policy.earlyMinimumHours}{" "}
                      hours before departure: {m.policy.lateRefundPercent}%
                      refund.
                    </span>
                    <span>
                      Under {m.policy.cutoffHours} hours: online cancellation is
                      closed.
                    </span>
                    <small>Demo estimates. No real money is transferred.</small>
                  </section>
                )}
                {m.role === "assistant" ? (
                  <AssistantText content={m.content} />
                ) : (
                  <p>{m.content}</p>
                )}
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
                <span className="smart-thinking-dots" aria-hidden="true">
                  <i />
                  <i />
                  <i />
                </span>
                Checking BusBD data…
              </p>
            )}
            {error && (
              <div role="alert" className="platform-error">
                {error}
                <div className="smart-error-actions">
                  <button
                    disabled={busy}
                    onClick={() => send(undefined, lastQuestion.current)}
                  >
                    Retry message
                  </button>
                </div>
              </div>
            )}
            {enabled === false && (
              <p className="platform-error">
                The assistant is currently unavailable. Search, booking and
                support remain available.
                <button
                  onClick={() => {
                    api
                      .assistantStatus()
                      .then((status) => setEnabled(status.enabled))
                      .catch(() => setEnabled(false));
                  }}
                >
                  Retry connection
                </button>
              </p>
            )}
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
            {busy && pending.current ? (
              <button
                type="button"
                className="smart-stop"
                aria-label="Stop"
                title="Stop generating"
                onClick={() => {
                  pending.current?.abort();
                  pending.current = null;
                  setBusy(false);
                  setText(lastQuestion.current);
                }}
              >
                <span aria-hidden="true" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void send()}
                disabled={!text.trim() || busy || !enabled}
                aria-label="Send message"
              >
                ↑
              </button>
            )}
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
