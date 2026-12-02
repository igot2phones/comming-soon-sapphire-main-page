import { NewsletterForm } from "@/components/NewsletterForm";
import { useMagnetic } from "@/hooks/useMagnetic";
import { usePointerGlow } from "@/hooks/usePointerGlow";
import { useReveal } from "@/hooks/useReveal";
import { DISCORD_URL } from "@/lib/site";
import { ArrowRight, DiscordIcon, MailIcon } from "./icons";
import { SectionLabel, Words } from "./text";

type Vars = React.CSSProperties & Record<`--${string}`, string | number>;

/** Frosted card with a pointer-tracking spotlight and a gentle 3D tilt. */
function Card({
  className = "",
  children,
  ...rest
}: React.HTMLAttributes<HTMLDivElement> & { className?: string }) {
  const ref = usePointerGlow<HTMLDivElement>(true, 2.4);
  return (
    <div ref={ref} className={`card ${className}`} {...rest}>
      {children}
    </div>
  );
}

/**
 * The waitlist. The gem perches above the headline as a beacon (rings pulse
 * out from it); below, the newsletter form and the Discord invite.
 */
export function Signal() {
  const ref = useReveal<HTMLElement>();
  const discordMagnet = useMagnetic<HTMLAnchorElement>(0.14);

  return (
    <section id="newsletter" ref={ref} className="signal">
      <div className="signal-beacon" aria-hidden>
        {[0, 1, 2].map((c) => (
          <span key={c} className="signal-ring" style={{ "--c": c } as Vars} />
        ))}
        <div data-gem-anchor="signal" data-gem-glow="1.2" className="absolute inset-[16%]" />
      </div>

      <div data-reveal>
        <SectionLabel index="03">Stay in the loop</SectionLabel>
      </div>
      <h2 className="display signal-title rise-words">
        <Words text="Be the first to know." accent={["know."]} />
      </h2>
      <p className="lede signal-lede" data-reveal style={{ "--d": "0.25s" } as Vars}>
        Join the waitlist and we'll let you know the moment Sapphire Servers goes live.
      </p>

      <div className="signal-grid">
        <Card data-reveal style={{ "--d": "0.1s" } as Vars}>
          <div className="card-kicker">
            <span className="card-chip">
              <MailIcon className="h-4 w-4" />
            </span>
            Newsletter
          </div>
          <h3 className="display card-title">
            Get launch updates by <em>email.</em>
          </h3>
          <p className="card-text">
            One quiet email when we go live — no spam, no noise. Just the news you've been waiting
            for.
          </p>
          <div className="card-foot">
            <NewsletterForm />
          </div>
        </Card>

        <Card className="card-discord" data-reveal style={{ "--d": "0.22s" } as Vars}>
          <div className="card-kicker">
            <span className="card-chip">
              <DiscordIcon className="h-4 w-4" />
            </span>
            Community
          </div>
          <h3 className="display card-title">
            Join us on <em>Discord.</em>
          </h3>
          <p className="card-text">
            Hang out with the team, get behind-the-scenes peeks, and shape Sapphire Servers as we
            build it.
          </p>
          <ul className="card-list">
            <li>Early sneak peeks & announcements</li>
            <li>Direct chat with the team</li>
            <li>Share feedback & feature ideas</li>
          </ul>
          <div className="card-foot">
            <a
              ref={discordMagnet}
              href={DISCORD_URL}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Join the Sapphire Servers Discord"
              className="btn btn-discord w-full sm:w-auto sm:min-w-[15rem]"
            >
              <DiscordIcon className="h-4 w-4" />
              Join the Discord
              <span className="btn-arrow">
                <ArrowRight className="h-4 w-4" />
              </span>
            </a>
          </div>
        </Card>
      </div>
    </section>
  );
}
