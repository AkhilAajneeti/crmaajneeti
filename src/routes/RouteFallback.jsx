import React from "react";

// Shown for the moment a page's code is still downloading. Looks the same as
// the splash in index.html, which it follows on the first load.
const RouteFallback = () => (
  <div
    className="min-h-screen flex items-center justify-center bg-background"
    role="status"
    aria-live="polite"
  >
    <div className="relative h-14 w-14">
      <div className="absolute inset-0 rounded-full border-[3px] border-border border-t-primary animate-spin" />
      <img
        src="/assets/images/aajneeti-favicon.png"
        alt=""
        className="absolute inset-[15px] h-[26px] w-[26px] object-contain"
      />
    </div>
    <span className="sr-only">Loading…</span>
  </div>
);

export default RouteFallback;
