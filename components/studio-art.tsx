export default function Art({ id }: { id: number }) {
  const colors = [
    ["#e7e3ff", "#9582fa", "#513dbe"],
    ["#ffe6d2", "#ff996c", "#eb5451"],
    ["#d5f2f1", "#54c7c1", "#146985"],
    ["#e5ecff", "#7ca9ff", "#4357ca"],
  ][id];
  return (
    <svg
      viewBox="0 0 240 86"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={"g" + id} x1="0" x2="1" y1="0" y2="1">
          {colors.map((c, i) => (
            <stop key={i} offset={i / 2} stopColor={c} />
          ))}
        </linearGradient>
      </defs>
      <rect width="240" height="86" fill={colors[0]} />
      {id === 0 &&
        Array.from({ length: 20 }, (_, i) => (
          <ellipse
            key={i}
            cx={95 + i * 3}
            cy={41 + Math.sin(i / 4) * 10}
            rx="54"
            ry="30"
            transform={"rotate(" + i * 7 + " 120 43)"}
            fill="none"
            stroke={"url(#g" + id + ")"}
            strokeWidth="4"
          />
        ))}
      {id === 1 && (
        <>
          <circle cx="144" cy="30" r="20" fill="#fff8d8" />
          {Array.from({ length: 5 }, (_, i) => (
            <path
              key={i}
              d={
                "M-20 " +
                (30 + i * 13) +
                " Q50 " +
                (i * 9 - 28) +
                " 120 " +
                (50 + i * 9) +
                " T260 " +
                (12 + i * 11) +
                " V110 H-20Z"
              }
              fill="url(#g1)"
              stroke="#fff8"
              strokeWidth="1.5"
            />
          ))}
        </>
      )}
      {id === 2 &&
        Array.from({ length: 37 }, (_, i) => (
          <rect
            key={i}
            x={11 + i * 6}
            y={41 - Math.pow(Math.sin((i + 1) / 4), 2) * 32}
            width="4"
            height={5 + Math.pow(Math.sin((i + 1) / 4), 2) * 64}
            rx="2"
            fill="url(#g2)"
          />
        ))}
      {id === 3 &&
        Array.from({ length: 8 }, (_, i) => (
          <rect
            key={i}
            x={48 + 11 * i}
            y={12 + 3 * Math.cos(i)}
            width="63"
            height="64"
            rx="13"
            transform={"rotate(" + (i * 8 - 25) + " 120 48)"}
            fill="url(#g3)"
            stroke="#fff9"
          />
        ))}
    </svg>
  );
}
