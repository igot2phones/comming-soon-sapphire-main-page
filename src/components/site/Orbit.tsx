/**
 * An interlude with nothing in the DOM but room: the stage sets the page's
 * own words in orbit around the stone. Purely decorative, so it is hidden
 * from assistive tech and absent from the still layout.
 */
export function Orbit() {
  return (
    <section id="orbit" className="orbit" aria-hidden>
      <div className="orbit-pin">
        <div data-gem="orbit" className="orbit-mark" />
      </div>
    </section>
  );
}
