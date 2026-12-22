import React from "react";
import { motion, useReducedMotion } from "framer-motion";
import { BUCKET, BUCKET_META } from "../utils/queueEngine";

/**
 * The Priority Ladder.
 *
 * A pie chart would answer "what proportion of my queue is promised
 * callbacks" — a question nobody asks. The question a caller and a manager
 * both actually have is "what is in front of me, and how deep is it", and
 * that is an ORDERED question. So the chart is ordered: six rungs, top to
 * bottom, in exactly the priority the queue serves them. Reading downwards
 * is reading the queue.
 *
 * Width is linear in count, scaled to the largest bucket rather than to the
 * total. Scaling to the total would squash every rung flat on a queue that is
 * 90% one bucket, which is the normal case and the case where the small
 * buckets matter most — one promised callback hiding under 300 unreached
 * leads is precisely what gets missed.
 *
 * The rung number is shown rather than implied by position: the queue's whole
 * promise is "1 before 2 before 3", and a caller who can name the rung they
 * are on can argue with the order when it is wrong.
 */
const PriorityLadder = ({ counts = {}, activeBucket }) => {
  const reduceMotion = useReducedMotion();

  const rungs = Object.values(BUCKET)
    .sort((a, b) => a - b)
    .map((bucket) => ({
      bucket,
      meta: BUCKET_META[bucket],
      count: counts[bucket] || 0,
    }));

  const max = Math.max(1, ...rungs.map((r) => r.count));
  const total = rungs.reduce((sum, r) => sum + r.count, 0);

  return (
    <div className="rounded-2xl border border-border bg-card p-4 sm:p-5">
      <div className="mb-4 flex items-center justify-between gap-3">
        <h3 className="flex items-center gap-2 text-sm font-semibold text-foreground">
          <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-primary/10 text-primary">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path
                d="M12 2 2 7l10 5 10-5-10-5Zm0 9L2 16l10 5 10-5-10-5Z"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinejoin="round"
              />
            </svg>
          </span>
          Priority Ladder
        </h3>
        <span className="shrink-0 text-xs text-muted-foreground">
          <span className="font-semibold text-foreground tabular-nums">
            {total}
          </span>{" "}
          waiting
        </span>
      </div>

      <ol className="space-y-3">
        {rungs.map(({ bucket, meta, count }, i) => {
          const isActive = bucket === activeBucket;
          const width = count === 0 ? 0 : Math.max(6, (count / max) * 100);

          return (
            <li
              key={bucket}
              className={`flex gap-2.5 rounded-xl px-2 py-1.5 transition-colors ${
                isActive ? "bg-muted/70 ring-1 ring-inset" : ""
              }`}
              style={isActive ? { "--tw-ring-color": `${meta.tone}59` } : undefined}
            >
              {/* The rung's number, in the rung's colour. Faded when empty, so
                  a glance down the column shows which rungs are live. */}
              <span
                aria-hidden="true"
                className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10.5px] font-bold text-white"
                style={{ backgroundColor: meta.tone, opacity: count ? 1 : 0.35 }}
              >
                {bucket}
              </span>

              <div className="min-w-0 flex-1">
                <div className="flex items-baseline justify-between gap-2">
                  <p className="min-w-0 truncate text-[12.5px]">
                    <span
                      className={
                        isActive
                          ? "font-semibold text-foreground"
                          : "font-medium text-foreground/90"
                      }
                    >
                      {meta.label}
                    </span>
                    <span className="text-muted-foreground"> · {meta.hint}</span>
                  </p>
                  <span
                    className={`shrink-0 text-[13px] font-bold tabular-nums ${
                      count ? "text-foreground" : "text-muted-foreground/40"
                    }`}
                  >
                    {count}
                  </span>
                </div>

                <div className="mt-1.5 h-[5px] w-full overflow-hidden rounded-full bg-muted">
                  <motion.div
                    className="h-full rounded-full"
                    style={{ backgroundColor: meta.tone }}
                    initial={reduceMotion ? false : { width: 0 }}
                    animate={{ width: `${width}%` }}
                    transition={{
                      duration: reduceMotion ? 0 : 0.5,
                      delay: reduceMotion ? 0 : i * 0.05,
                      ease: "easeOut",
                    }}
                  />
                </div>
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
};

export default PriorityLadder;
