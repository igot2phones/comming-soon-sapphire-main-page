import { NewsletterForm } from "@/components/NewsletterForm";
import { useMagnetic } from "@/hooks/useMagnetic";
import { useReveal } from "@/hooks/useReveal";
import { DISCORD_URL } from "@/lib/site";
import { ArrowRight, DiscordIcon, MailIcon } from "./icons";
import { Label, Rise, Roll, type Vars } from "./text";

/**
 * The waitlist. The stone hangs above as a beacon over a sea of light, then
 * sinks behind the two panels and lights them from the back. They are glass
 * that the stage bends the scene through (`data-glass`), or plain CSS glass
 * where it can't.
 */
export function Signal() {
  const ref = useReveal<HTMLElement>();
  const discord = useMagnetic<HTMLAnchorElement>(0.12);

  return (
    <section id="newsletter" ref={ref} className="signal">
      <div data-gem="signal" className="signal-mark" aria-hidden>
        <i className="still-gem" />
      </div>
      <Label>Stay in the loop</Label>
      <h2 className="display signal-title" data-words>
        <Rise text="Be the first to know." accent={["know."]} />
      </h2>
      <p className="lede signal-lede" data-reveal style={{ "--d": "0.25s" } as Vars}>
        Join the waitlist and we'll let you know the moment Sapphire Servers goes live.
      </p>

      <div id="signup" className="panels">
        <div className="panel" data-glass data-reveal>
          <i data-gem="glass" className="glass-mark" aria-hidden />
          <p className="panel-kicker">
            <MailIcon className="panel-icon" />
            Newsletter
          </p>
          <h3 className="display panel-title">
            Get launch updates by <em>email.</em>
          </h3>
          <p className="panel-text">
            One quiet email when we go live — no spam, no noise. Just the news you've been waiting
            for.
          </p>
          <div className="panel-foot">
            <NewsletterForm />
          </div>
        </div>

        <div
          className="panel panel-discord"
          data-glass
          data-reveal
          style={{ "--d": "0.12s" } as Vars}
        >
          <p className="panel-kicker">
            <DiscordIcon className="panel-icon" />
            Community
          </p>
          <h3 className="display panel-title">
            Join us on <em>Discord.</em>
          </h3>
          <p className="panel-text">
            Hang out with the team, get behind-the-scenes peeks, and shape Sapphire Servers as we
            build it.
          </p>
          <ul className="panel-list">
            <li>Early sneak peeks & announcements</li>
            <li>Direct chat with the team</li>
            <li>Share feedback & feature ideas</li>
          </ul>
          <div className="panel-foot">
            <a
              ref={discord}
              href={DISCORD_URL}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Join the Sapphire Servers Discord"
              className="btn btn-discord"
            >
              <DiscordIcon className="btn-icon" />
              <Roll>Join the Discord</Roll>
              <ArrowRight className="btn-icon btn-go" />
            </a>
          </div>
        </div>
      </div>
    </section>
  );
}
