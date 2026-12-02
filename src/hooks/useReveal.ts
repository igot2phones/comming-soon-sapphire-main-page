import { useEffect, useRef } from "react";

/**
 * One-shot scroll reveals. Attach the returned ref to a container; every
 * descendant carrying `data-reveal` (fade/rise/unblur) or the `.rise-words`
 * class (words rising out of their baseline) gets `.is-in` the first time it
 * enters the viewport. Stagger with `style={{ "--d": "0.2s" }}`.
 *
 * No bottom inset on the observer: elements pinned to the very end of the
 * page (the footer) must still be able to intersect. SSR-safe, and the CSS
 * shows everything outright under prefers-reduced-motion / no scripting.
 */
export function useReveal<T extends HTMLElement>() {
  const ref = useRef<T>(null);

  useEffect(() => {
    const root = ref.current;
    if (!root) return;
    const targets = Array.from(root.querySelectorAll<HTMLElement>("[data-reveal], .rise-words"));
    if (root.matches("[data-reveal], .rise-words")) targets.push(root);
    if (targets.length === 0) return;

    if (typeof IntersectionObserver === "undefined") {
      targets.forEach((el) => el.classList.add("is-in"));
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            entry.target.classList.add("is-in");
            observer.unobserve(entry.target);
          }
        }
      },
      { threshold: 0.12 },
    );
    targets.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, []);

  return ref;
}
