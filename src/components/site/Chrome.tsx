import { useEffect, useRef, useState } from "react";
import { useFrame } from "@/hooks/useFrame";
import { DISCORD_URL, goTo } from "@/lib/site";
import { DiscordIcon, GemMark } from "./icons";
import { Roll, type Vars } from "./text";

/** Brand on the left; Discord and a shortcut to the form on the right. */
export function SiteHeader() {
  const ref = useRef<HTMLElement>(null);
  const about = useRef(1e5);
  const solid = useRef(false);

  // Once copy scrolls beneath it, a soft shadow keeps the header readable.
  useFrame(
    (m) => {
      const on = about.current < m.vh * 0.4;
      if (on === solid.current) return;
      solid.current = on;
      ref.current?.classList.toggle("is-solid", on);
    },
    () => {
      about.current = document.getElementById("about")?.getBoundingClientRect().top ?? 1e5;
    },
  );

  // Buttons carry a highlight that follows the pointer across them.
  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      const btn = (e.target as Element | null)?.closest?.<HTMLElement>(".btn");
      if (!btn) return;
      const r = btn.getBoundingClientRect();
      btn.style.setProperty("--mx", `${(e.clientX - r.left).toFixed(0)}px`);
      btn.style.setProperty("--my", `${(e.clientY - r.top).toFixed(0)}px`);
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    return () => window.removeEventListener("pointermove", onMove);
  }, []);

  return (
    <header ref={ref} className="header">
      <a
        href="#top"
        className="brand"
        aria-label="Sapphire Servers — back to top"
        onClick={(e) => {
          e.preventDefault();
          goTo("top");
        }}
        data-enter
      >
        <GemMark className="brand-mark" />
        Sapphire Servers
      </a>
      <div className="header-end" data-enter style={{ "--d": "0.08s" } as Vars}>
        <a
          href={DISCORD_URL}
          target="_blank"
          rel="noopener noreferrer"
          aria-label="Join the Sapphire Servers Discord"
          className="btn btn-glass btn-round"
        >
          <DiscordIcon className="btn-icon" />
        </a>
        <button type="button" className="btn btn-glass btn-small" onClick={() => goTo("signup")}>
          <Roll>Notify Me</Roll>
        </button>
      </div>
    </header>
  );
}

const STOPS = [
  { id: "top", el: "hero", label: "Coming soon" },
  { id: "about", el: "about", label: "About the Redesign" },
  { id: "newsletter", el: "newsletter", label: "Stay in the loop" },
] as const;

/**
 * A thin rail on the right edge: one mark per section, and a bead of light
 * that travels between them with the scroll. Desktop only.
 */
export function Rail() {
  const bead = useRef<HTMLSpanElement>(null);
  const tops = useRef<number[]>([]);
  const activeRef = useRef(0);
  const last = useRef(-1);
  const [active, setActive] = useState(0);

  useFrame(
    (m) => {
      const t = tops.current;
      if (t.length < STOPS.length) return;
      let now = 0;
      let along = 0;
      for (let i = 0; i < STOPS.length; i++) {
        if (t[i] > m.vh * 0.5) break;
        now = i;
        const end = i + 1 < STOPS.length ? t[i + 1] : t[i] + (m.max - m.y) + m.vh * 0.001;
        const f = Math.min(1, Math.max(0, -t[i] / Math.max(1, end - t[i])));
        along = i + (i + 1 < STOPS.length ? f : 0);
      }
      if (Math.abs(along - last.current) > 0.002) {
        last.current = along;
        if (bead.current)
          bead.current.style.transform = `translate3d(0,${(along * 2.5).toFixed(3)}rem,0)`;
      }
      if (now !== activeRef.current) {
        activeRef.current = now;
        setActive(now);
      }
    },
    () => {
      tops.current = STOPS.map(
        (s) => document.getElementById(s.el)?.getBoundingClientRect().top ?? 1e5,
      );
    },
  );

  return (
    <nav className="rail" aria-label="Sections" data-enter style={{ "--d": "0.4s" } as Vars}>
      {STOPS.map((s, i) => (
        <button
          key={s.id}
          type="button"
          aria-label={s.label}
          aria-current={active === i ? "true" : undefined}
          onClick={() => goTo(s.id)}
        >
          <span aria-hidden>{s.label}</span>
        </button>
      ))}
      <span ref={bead} className="rail-bead" aria-hidden />
    </nav>
  );
}
