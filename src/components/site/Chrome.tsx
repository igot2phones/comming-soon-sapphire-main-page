import { useEffect, useRef, useState } from "react";
import { useFrame } from "@/hooks/useFrame";
import { damp } from "@/lib/motion";
import { DISCORD_URL, scrollToId } from "@/lib/site";
import { DiscordIcon, GemMark } from "./icons";

/**
 * Fixed header: wordmark left, Discord + notify shortcut right. A dark
 * scrim fades in behind it once page content starts scrolling underneath
 * (i.e. after the hero), so the chrome stays legible without boxing in the
 * hero itself.
 */
export function SiteHeader() {
  const ref = useRef<HTMLElement>(null);
  const aboutTop = useRef(1e5);
  const solid = useRef(false);

  useFrame(
    (m) => {
      const on = aboutTop.current < m.vh * 0.3;
      if (on !== solid.current) {
        solid.current = on;
        ref.current?.classList.toggle("is-solid", on);
      }
    },
    () => {
      aboutTop.current = document.getElementById("about")?.getBoundingClientRect().top ?? 1e5;
    },
  );

  return (
    <header ref={ref} className="site-header">
      <a
        href="#top"
        className="brand"
        aria-label="Sapphire Servers — back to top"
        onClick={(e) => {
          e.preventDefault();
          scrollToId("hero");
        }}
        data-rise
      >
        <GemMark className="brand-mark" />
        <span>Sapphire Servers</span>
      </a>
      <div className="header-actions" data-rise style={{ "--d": "0.1s" } as React.CSSProperties}>
        <a
          href={DISCORD_URL}
          target="_blank"
          rel="noopener noreferrer"
          aria-label="Join the Sapphire Servers Discord"
          className="icon-btn"
        >
          <DiscordIcon className="h-4 w-4" />
        </a>
        <button
          type="button"
          className="btn btn-ghost header-pill"
          onClick={() => scrollToId("newsletter")}
        >
          Notify Me
        </button>
      </div>
    </header>
  );
}

const SECTIONS = [
  { id: "hero", n: "01", label: "Coming soon" },
  { id: "about", n: "02", label: "About the Redesign" },
  { id: "newsletter", n: "03", label: "Stay in the loop" },
] as const;

/**
 * Page progress: a hairline along the top edge (all screens) and a numbered
 * section rail on the right (desktop). Active section = the last one whose
 * top has crossed the middle of the viewport.
 */
export function Progress() {
  const barRef = useRef<HTMLSpanElement>(null);
  const [active, setActive] = useState<string>(SECTIONS[0].id);
  const tops = useRef<number[]>([]);
  const activeRef = useRef(active);

  useFrame(
    (m) => {
      if (barRef.current) {
        const p = m.max > 0 ? m.y / m.max : 0;
        barRef.current.style.scale = `${p.toFixed(4)} 1`;
      }
      let current: string = SECTIONS[0].id;
      SECTIONS.forEach((s, i) => {
        if (i > 0 && tops.current[i] <= m.vh / 2) current = s.id;
      });
      if (current !== activeRef.current) {
        activeRef.current = current;
        setActive(current);
      }
    },
    () => {
      tops.current = SECTIONS.map(
        (s) => document.getElementById(s.id)?.getBoundingClientRect().top ?? Infinity,
      );
    },
  );

  return (
    <>
      <div className="progress" aria-hidden>
        <span ref={barRef} />
      </div>
      <nav className="rail" aria-label="Sections">
        {SECTIONS.map((s) => (
          <button
            key={s.id}
            type="button"
            className="rail-item"
            aria-label={s.label}
            aria-current={active === s.id ? "true" : undefined}
            onClick={() => scrollToId(s.id)}
          >
            {s.n}
          </button>
        ))}
      </nav>
    </>
  );
}

/**
 * A soft ring that trails the pointer and swells over anything clickable.
 * Purely additive — the native cursor stays, so nothing depends on it.
 * Fine pointers only; never shown under reduced motion.
 */
export function Cursor() {
  const ref = useRef<HTMLDivElement>(null);
  const pos = useRef({ x: 0, y: 0, init: false });

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const over = (e: PointerEvent) => {
      const hot = !!(e.target as Element | null)?.closest?.(
        "a, button, input, textarea, select, label, [role='button']",
      );
      el.classList.toggle("is-hot", hot);
    };
    const down = () => el.classList.add("is-down");
    const up = () => el.classList.remove("is-down");
    const leave = () => el.classList.remove("is-on");
    window.addEventListener("pointerover", over, { passive: true });
    window.addEventListener("pointerdown", down, { passive: true });
    window.addEventListener("pointerup", up, { passive: true });
    document.documentElement.addEventListener("pointerleave", leave);
    return () => {
      window.removeEventListener("pointerover", over);
      window.removeEventListener("pointerdown", down);
      window.removeEventListener("pointerup", up);
      document.documentElement.removeEventListener("pointerleave", leave);
    };
  }, []);

  useFrame((m) => {
    const el = ref.current;
    if (!el || !m.fine || m.reduced || !m.pointerSeen) return;
    const p = pos.current;
    if (!p.init) {
      p.x = m.px;
      p.y = m.py;
      p.init = true;
      el.classList.add("is-on");
    }
    p.x = damp(p.x, m.px, 16, m.dt);
    p.y = damp(p.y, m.py, 16, m.dt);
    el.style.translate = `${p.x.toFixed(1)}px ${p.y.toFixed(1)}px`;
    if (!el.classList.contains("is-on")) el.classList.add("is-on");
  });

  return <div ref={ref} aria-hidden className="cursor-ring" />;
}
