import { useEffect, useRef, useState } from "react";
import { sapphire } from "@/components/sapphire/bus";
import { ArrowRight } from "@/components/site/icons";

const RECAPTCHA_SCRIPT_SRC = "https://www.google.com/recaptcha/api.js?render=explicit";

type RecaptchaOptions = {
  sitekey: string;
  callback: (token: string) => void;
  "error-callback"?: () => void;
  "expired-callback"?: () => void;
  theme?: "light" | "dark";
  size?: "normal" | "compact" | "invisible";
};

declare global {
  interface Window {
    grecaptcha?: {
      render: (element: string | HTMLElement, options: RecaptchaOptions) => number;
      reset: (widgetId?: number) => void;
      ready?: (cb: () => void) => void;
    };
  }
}

const SITE_KEY = import.meta.env.VITE_RECAPTCHA_SITE_KEY as string | undefined;

function loadRecaptchaScript(): Promise<void> {
  if (typeof window === "undefined") return Promise.resolve();
  if (window.grecaptcha && typeof window.grecaptcha.render === "function") {
    return Promise.resolve();
  }
  const existing = document.querySelector<HTMLScriptElement>(
    `script[src="${RECAPTCHA_SCRIPT_SRC}"]`,
  );
  if (existing) {
    return new Promise((resolve) => {
      existing.addEventListener("load", () => resolve(), { once: true });
      if (window.grecaptcha && typeof window.grecaptcha.render === "function") resolve();
    });
  }
  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = RECAPTCHA_SCRIPT_SRC;
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error("Failed to load reCAPTCHA"));
    document.head.appendChild(script);
  });
}

/** A signup landed: the gem pulses and motes burst from the field. */
function celebrate(origin: HTMLElement | null) {
  sapphire.pulse();
  if (!origin || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  for (let i = 0; i < 18; i++) {
    const mote = document.createElement("span");
    const angle = (i / 18) * Math.PI * 2 + Math.random() * 0.5;
    const dist = 70 + Math.random() * 120;
    mote.className = "burst";
    mote.style.setProperty("--bx", `${(Math.cos(angle) * dist).toFixed(0)}px`);
    mote.style.setProperty("--by", `${(Math.sin(angle) * dist * 0.7).toFixed(0)}px`);
    mote.style.animationDelay = `${(Math.random() * 0.12).toFixed(2)}s`;
    origin.appendChild(mote);
    mote.addEventListener("animationend", () => mote.remove(), { once: true });
  }
}

export function NewsletterForm() {
  const [email, setEmail] = useState("");
  const [status, setStatus] = useState<"idle" | "success" | "error">("idle");
  const [message, setMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [widgetFailed, setWidgetFailed] = useState(false);
  const tokenRef = useRef<string>("");
  const widgetContainerRef = useRef<HTMLDivElement | null>(null);
  const widgetIdRef = useRef<number | null>(null);
  const fieldRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!SITE_KEY) return; // Local dev without reCAPTCHA configured.
    let cancelled = false;
    loadRecaptchaScript()
      .then(() => {
        if (cancelled || !widgetContainerRef.current || !window.grecaptcha) {
          if (!cancelled && !window.grecaptcha) setWidgetFailed(true);
          return;
        }
        const doRender = () => {
          if (cancelled || !widgetContainerRef.current || !window.grecaptcha) return;
          try {
            widgetIdRef.current = window.grecaptcha.render(widgetContainerRef.current, {
              sitekey: SITE_KEY,
              theme: "dark",
              size: "normal",
              callback: (token: string) => {
                tokenRef.current = token;
              },
              "expired-callback": () => {
                tokenRef.current = "";
              },
              "error-callback": () => {
                tokenRef.current = "";
                setWidgetFailed(true);
              },
            });
          } catch {
            setWidgetFailed(true);
          }
        };
        if (typeof window.grecaptcha.ready === "function") {
          window.grecaptcha.ready(doRender);
        } else {
          doRender();
        }
      })
      .catch(() => {
        if (!cancelled) setWidgetFailed(true);
      });
    return () => {
      cancelled = true;
      // reCAPTCHA has no "remove" API; reset clears any pending token.
      if (widgetIdRef.current !== null && window.grecaptcha) {
        try {
          window.grecaptcha.reset(widgetIdRef.current);
        } catch {
          /* ignore */
        }
        widgetIdRef.current = null;
      }
    };
  }, []);

  const resetWidget = () => {
    tokenRef.current = "";
    if (widgetIdRef.current !== null && window.grecaptcha) {
      try {
        window.grecaptcha.reset(widgetIdRef.current);
      } catch {
        /* ignore */
      }
    }
  };

  const onSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (submitting) return;

    const trimmed = email.trim();
    const valid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed);
    if (!valid) {
      setStatus("error");
      setMessage("Please enter a valid email address.");
      return;
    }

    if (SITE_KEY && !tokenRef.current) {
      setStatus("error");
      setMessage(
        widgetFailed
          ? "Verification couldn't load. Please disable any ad/script blocker for this site and refresh."
          : "Please complete the verification challenge.",
      );
      return;
    }

    // Honeypot — never user-visible, expected to stay empty.
    const formEl = e.currentTarget;
    const honeypot = (formEl.elements.namedItem("website") as HTMLInputElement | null)?.value ?? "";

    setSubmitting(true);
    setStatus("idle");
    setMessage("");

    try {
      const res = await fetch("/api/subscribe", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          email: trimmed,
          website: honeypot,
          "g-recaptcha-response": tokenRef.current,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
      };
      if (res.ok && data.ok) {
        setStatus("success");
        setMessage("You're on the list. We'll be in touch.");
        setEmail("");
        resetWidget();
        celebrate(fieldRef.current);
      } else {
        const errMap: Record<string, string> = {
          invalid_email: "Please enter a valid email address.",
          captcha_required: SITE_KEY
            ? "Please complete the verification challenge."
            : "Verification is currently unavailable. Please try again later.",
          captcha_failed: "Verification failed. Please try again.",
          rate_limited: "Too many attempts. Please try again later.",
          payload_too_large: "Submission was too large.",
          forbidden: "This domain is not allowed to submit newsletter signups.",
          server_misconfigured: "Newsletter storage is not configured yet.",
          server_error: "Newsletter storage failed. Please try again later.",
        };
        setStatus("error");
        setMessage((data.error && errMap[data.error]) || "Something went wrong. Please try again.");
        resetWidget();
      }
    } catch {
      setStatus("error");
      setMessage("Network error. Please try again.");
      resetWidget();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={onSubmit} className="signup" noValidate>
      <div ref={fieldRef} className="signup-field">
        <input
          type="email"
          value={email}
          onChange={(e) => {
            setEmail(e.target.value);
            setStatus("idle");
          }}
          placeholder="Enter your email to get notified"
          className="signup-input"
          aria-label="Email address"
          autoComplete="email"
          required
          disabled={submitting}
        />
        {/* Honeypot — visually hidden, off-screen, and excluded from tab order.
            Real users never see or fill it; many bots will. */}
        <input
          type="text"
          name="website"
          tabIndex={-1}
          autoComplete="off"
          aria-hidden="true"
          className="absolute left-[-9999px] top-[-9999px] h-0 w-0 opacity-0"
        />
        <button type="submit" disabled={submitting} className="btn btn-sapphire">
          {submitting ? "Sending…" : "Notify Me"}
          <span className="btn-arrow">
            <ArrowRight className="h-4 w-4" />
          </span>
        </button>
      </div>

      {SITE_KEY && (
        <div
          ref={widgetContainerRef}
          className="signup-captcha flex min-h-[78px] justify-center sm:justify-start"
          aria-label="Verification challenge"
        />
      )}

      {SITE_KEY && widgetFailed && status === "idle" && (
        <p role="status" className="signup-status is-err">
          Verification couldn&apos;t load. Please disable any ad/script blocker for this site and
          refresh.
        </p>
      )}

      {status !== "idle" && (
        <p role="status" className={`signup-status ${status === "success" ? "is-ok" : "is-err"}`}>
          {message}
        </p>
      )}
    </form>
  );
}
