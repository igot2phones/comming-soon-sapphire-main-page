import { useReveal } from "@/hooks/useReveal";
import { Label, Lit, Rise } from "./text";

/**
 * The stone and the four previews it projects play out on the stage beside
 * this copy; `data-stage` / `data-gem` tell the director where.
 */
export function About() {
  const ref = useReveal<HTMLElement>();

  return (
    <section id="about" ref={ref} className="about" data-track>
      <div data-stage className="about-stage" aria-hidden>
        <div className="still-shots">
          {[2, 1, 3, 4].map((n) => (
            <img key={n} src={`/assets/spoiler-${n}.png`} alt="" loading="lazy" decoding="async" />
          ))}
        </div>
        <div data-gem="about" className="about-mark">
          <i className="still-gem" />
        </div>
      </div>
      <div className="about-copy">
        <Label>About the Redesign</Label>
        <h2 className="display about-title" data-words>
          <Rise text="Beyond traditional hosting." accent={["hosting."]} />
        </h2>
        <Lit
          className="lede about-lede"
          text="We're developing a from-the-ground-up solution designed to go far beyond traditional game hosting — evolving into a powerful, scalable, next-generation platform."
        />
      </div>
    </section>
  );
}
