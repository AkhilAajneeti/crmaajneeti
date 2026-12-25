import React from "react";

// Shown for the moment a page's code is still downloading.
const RouteFallback = () => (
  <div
    className="min-h-screen flex items-center justify-center bg-background"
    role="status"
    aria-live="polite"
  >
    <div className="h-8 w-8 rounded-full border-2 border-border border-t-primary animate-spin" />
    <span className="sr-only">Loading…</span>
  </div>
);

export default RouteFallback;
