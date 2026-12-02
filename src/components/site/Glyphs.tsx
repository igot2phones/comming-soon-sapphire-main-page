type Vars = React.CSSProperties & Record<`--${string}`, string | number>;

/** More Power — a pulsing core inside counter-rotating rings. */
export function PowerGlyph() {
  const rays = Array.from({ length: 12 }, (_, i) => {
    const a = (i * Math.PI) / 6;
    return {
      x1: 60 + Math.cos(a) * 49,
      y1: 60 + Math.sin(a) * 49,
      x2: 60 + Math.cos(a) * 57,
      y2: 60 + Math.sin(a) * 57,
    };
  });
  return (
    <svg
      viewBox="0 0 120 120"
      fill="none"
      stroke="currentColor"
      aria-hidden
      className="pillar-glyph"
    >
      <circle cx="60" cy="60" r="17" strokeWidth="1" strokeOpacity="0.9" />
      <circle className="g-spin" cx="60" cy="60" r="29" strokeWidth="1" strokeDasharray="3 6" />
      <circle
        className="g-spin-rev"
        cx="60"
        cy="60"
        r="41"
        strokeWidth="1"
        strokeDasharray="1 8"
        strokeOpacity="0.8"
      />
      {rays.map((r, i) => (
        <line
          key={i}
          className="g-ray"
          style={{ "--c": i } as Vars}
          x1={r.x1.toFixed(2)}
          y1={r.y1.toFixed(2)}
          x2={r.x2.toFixed(2)}
          y2={r.y2.toFixed(2)}
          strokeWidth="1.4"
          strokeLinecap="round"
        />
      ))}
      <circle className="g-pulse" cx="60" cy="60" r="5.5" fill="currentColor" stroke="none" />
    </svg>
  );
}

/** More Features — modules lighting up in a travelling wave. */
export function FeaturesGlyph() {
  const cells = [];
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 3; col++) cells.push({ row, col });
  }
  return (
    <svg
      viewBox="0 0 120 120"
      fill="none"
      stroke="currentColor"
      aria-hidden
      className="pillar-glyph"
    >
      {cells.map(({ row, col }) => (
        <rect
          key={`${row}-${col}`}
          className="g-cell"
          style={{ "--c": row + col } as Vars}
          x={16 + col * 32}
          y={16 + row * 32}
          width="24"
          height="24"
          rx="6"
          strokeWidth="1"
          fill="currentColor"
          fillOpacity="0.04"
        />
      ))}
    </svg>
  );
}

/** More Control — faders finding their level. */
export function ControlGlyph() {
  // Each fader travels between two levels (fractions of the 88-unit track);
  // the knob offset and the lit part of the track share the same numbers.
  const tracks = [
    { y: 32, f0: 0.2, f1: 0.74, kd: "3.2s", kdl: "0s" },
    { y: 60, f0: 0.82, f1: 0.3, kd: "4.1s", kdl: "-1.2s" },
    { y: 88, f0: 0.36, f1: 0.92, kd: "3.7s", kdl: "-2.1s" },
  ].map((t) => ({ ...t, k0: `${(t.f0 * 88).toFixed(1)}px`, k1: `${(t.f1 * 88).toFixed(1)}px` }));
  return (
    <svg
      viewBox="0 0 120 120"
      fill="none"
      stroke="currentColor"
      aria-hidden
      className="pillar-glyph"
    >
      {tracks.map((t) => (
        <g key={t.y}>
          <line x1="16" y1={t.y} x2="104" y2={t.y} strokeWidth="1" strokeOpacity="0.3" />
          <rect
            className="g-fill"
            style={{ "--f0": t.f0, "--f1": t.f1, "--kd": t.kd, "--kdl": t.kdl } as Vars}
            x="16"
            y={t.y - 0.75}
            width="88"
            height="1.5"
            fill="currentColor"
            stroke="none"
          />
          <circle
            className="g-knob"
            style={{ "--k0": t.k0, "--k1": t.k1, "--kd": t.kd, "--kdl": t.kdl } as Vars}
            cx="16"
            cy={t.y}
            r="6.5"
            fill="#04071a"
            strokeWidth="1.4"
          />
        </g>
      ))}
    </svg>
  );
}
