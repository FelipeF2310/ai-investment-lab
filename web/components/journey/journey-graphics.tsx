// These illustrations carry no status or values. Every control has a text label.
const paths = {
  next: "M4 12h16m-6-6 6 6-6 6",
  upload: "M12 16V3m-5 5 5-5 5 5M4 14v5a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-5",
  resume: "M4 5v5h5M4.4 10A8 8 0 1 1 6 17m6-9v4l3 2",
  regression:
    "M10.3 4a2 2 0 0 1 3.4 0l8 14a2 2 0 0 1-1.7 3H4a2 2 0 0 1-1.7-3zM12 9v5m0 3h.01",
  incomplete:
    "M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M9 9a3 3 0 1 1 4 2.83c-.8.33-1 1-1 2.17m0 3h.01",
  supported: "M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M7.5 12l3 3 6-6",
  live: "M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 11v5m0-9h.01",
  file: "M13 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9zM13 2v7h7M8 13h8M8 17h5",
  search: "M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0ZM16 16l5 5",
  scenario:
    "M3 6h3m4 0h11M3 18h11m4 0h3M3 12h9m4 0h5M10 6a2 2 0 1 1-4 0 2 2 0 1 1 4 0M16 12a2 2 0 1 1-4 0 2 2 0 1 1 4 0M18 18a2 2 0 1 1-4 0 2 2 0 1 1 4 0",
};
export function JourneyIcon({ name }: { name: keyof typeof paths }) {
  return (
    <svg
      aria-hidden="true"
      className="journey-icon"
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={paths[name]} />
    </svg>
  );
}

export function LabWordmark() {
  return (
    <>
      <svg
        width="32"
        height="32"
        aria-hidden="true"
        viewBox="0 0 32 32"
        fill="currentColor"
      >
        <path d="M1 9 16 1l15 8-15 8zM1 16l4-2.2L16 19.6l11-5.8 4 2.2-15 8zM1 23l4-2.2L16 26.6l11-5.8 4 2.2-15 8z" />
      </svg>
      <span>
        AI Investment Lab<small>Evidence to decision</small>
      </span>
    </>
  );
}

// An expanded view of the paper layers in the wordmark.
export function ReviewSheets() {
  return (
    <svg
      className="journey-sheets"
      viewBox="0 0 420 260"
      role="img"
      aria-label="Synthetic example · Staff-reviewed case summaries"
      fill="none"
      strokeLinejoin="round"
      strokeLinecap="round"
    >
      <g stroke="#95baac" strokeWidth="1">
        <path
          d="m4 112 274-103m-142 184 278-104M6 154l177 97m41-239 183 99M37 75v107M380 73v103M167 162v86"
          strokeDasharray="3 5"
        />
        <path d="M29 99h16m-8-8v16m335-13h16m-8-8v16M159 229h16m-8-8v16M269 210h10m-5-5v10M102 38h10m-5-5v10" />
      </g>
      {[66, 60, 34, 29, 4, 0].map((y, i) => (
        <g
          key={y}
          transform={`matrix(.94 -.355 .86 .465 37 ${99 + y})`}
          stroke="#164939"
          strokeWidth="1.6"
        >
          <rect
            width="228"
            height="152"
            rx="10"
            fill={
              [
                "#102e29",
                "#265c4b",
                "#b4cdc2",
                "#d7eee4",
                "#b3c763",
                "#f8fbf6",
              ][i]
            }
          />
          {i === 3 && (
            <path
              d="M32 136h164"
              strokeWidth="2"
              strokeDasharray="3 5"
              stroke="#85ae9a"
            />
          )}
          {i === 5 && (
            <>
              <rect x="1" y="1" width="226" height="150" rx="9" fill="#fff" />
              <path d="M21 24h63" strokeWidth="8" />
              <path d="M22 42h181" stroke="#aac6b6" />
              <path
                d="M22 60h66m-66 13h119M22 86h110M22 99h84m-84 13h137m-137 13h65"
                stroke="#a0b9ae"
                strokeWidth="4"
              />
              <path d="M177 20h26m-15 9h15" strokeWidth="3" />
              <rect
                x="16"
                y="82"
                width="110"
                height="8"
                fill="#e6f452"
                stroke="none"
              />
              <path d="M22 86h101" strokeWidth="2.7" />
            </>
          )}
        </g>
      ))}
      <g transform="matrix(.94 -.355 .86 .465 37 79)">
        <g stroke="#123e32" strokeWidth="2">
          <path d="M162 116v73" strokeWidth="19" />
          <path d="M165 119v70" strokeWidth="15" stroke="#285f4c" />
          <path d="M170 125v59" strokeWidth="2" stroke="#7da698" />
          <circle cx="162" cy="74" r="51" fill="#144635" />
          <circle cx="166" cy="69" r="51" fill="#e5f348" />
          <circle cx="166" cy="69" r="42" fill="#fcfff9" />
          <path
            d="M139 51h42m-50 17h66m-59 17h48"
            stroke="#719584"
            strokeWidth="5.5"
          />
          <path d="M131 68h58" stroke="#e6f452" strokeWidth="13" />
          <path d="M133 68h54" strokeWidth="5" />
        </g>
      </g>
    </svg>
  );
}
