import React from "react";

/**
 * A tiny Santa hat tilted on the corner of the logo tile (sidebar and mobile
 * header). Place inside a `relative` parent; it sticks out over the top-right
 * corner and never takes clicks.
 */
const LogoSantaHat = ({ className = "" }) => (
  <svg
    aria-hidden="true"
    viewBox="0 0 40 34"
    className={`pointer-events-none absolute select-none drop-shadow-[0_2px_2px_rgba(15,23,42,0.25)] ${className}`}
  >
    {/* hat body, flopping to the right */}
    <path d="M6 25 C 7 14, 13 5, 23 3 C 30 2, 35 7, 35 15 C 35 17, 33 18, 31 17 C 30 12, 27 10, 25 11 C 26 16, 27 21, 30 25 Z" fill="#dc2626" />
    <path d="M25 11 C 26 16, 27 21, 30 25 L 25 25 C 23 20, 23 15, 25 11 Z" fill="#7f1d1d" fillOpacity="0.4" />
    {/* pom-pom */}
    <circle cx="33" cy="18" r="4" fill="#ffffff" />
    <circle cx="33" cy="18" r="4" fill="url(#hatPom)" />
    {/* fur brim */}
    <rect x="3" y="23" width="30" height="8" rx="4" fill="#ffffff" />
    <rect x="3" y="27" width="30" height="4" rx="2" fill="#e2e8f0" />
    <defs>
      <radialGradient id="hatPom" cx="35%" cy="30%" r="80%">
        <stop offset="0%" stopColor="#ffffff" stopOpacity="0" />
        <stop offset="100%" stopColor="#94a3b8" stopOpacity="0.7" />
      </radialGradient>
    </defs>
  </svg>
);

export default LogoSantaHat;
