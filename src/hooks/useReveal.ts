import { useEffect, useRef } from "react";

/**
 * One-shot reveals. Inside the returned ref's element, anything marked
 * `data-reveal` (fades up) or `data-words` (words rise out of their
 * baseline) gets `.is-in` the first time it is seen. Panels marked
 * `data-glass` also raise a flag the stage reads, so their glass forms at
 * the same moment. Stagger with `--d`.
 */
export function useReveal<T extends HTMLElement>() {
  const ref = useRef<T>(null);

  useEffect(() => {
    const root = ref.current;
    if (!root) return;
    const targets = root.querySelectorAll<HTMLElement>("[data-reveal], [data-words]");
    const show = (el: HTMLElement) => {
      el.classList.add("is-in");
      if (el.hasAttribute("data-glass")) el.dataset.shown = "1";
    };
    if (typeof IntersectionObserver === "undefined") {
      targets.forEach(show);
      return;
    }
    // No bottom inset: the footer sits at the very end of the page and has
    // to be able to intersect too.
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (!e.isIntersecting) continue;
          show(e.target as HTMLElement);
          io.unobserve(e.target);
        }
      },
      { threshold: 0.14 },
    );
    targets.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, []);

  return ref;
}
