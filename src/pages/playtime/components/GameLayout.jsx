import React from "react";
import Icon from "components/AppIcon";

/** Dimmed panel over the stage: start, pause and result screens. */
export const StageOverlay = ({ children }) => (
  <div className="absolute inset-0 z-10 flex items-center justify-center bg-black/80 p-6 text-center text-white">
    <div className="max-w-xs">{children}</div>
  </div>
);

export const StageButton = ({ icon, children, quiet = false, ...props }) => (
  <button
    type="button"
    className={`inline-flex h-11 items-center justify-center gap-2 rounded-xl px-5 text-sm font-semibold transition-transform active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white ${
      quiet
        ? "text-white/85 hover:bg-white/10 hover:text-white"
        : "bg-white text-[#5c0f1f] hover:bg-white/90"
    }`}
    {...props}
  >
    {icon && <Icon name={icon} size={16} />}
    {children}
  </button>
);

const Key = ({ children }) => (
  <kbd className="inline-flex min-w-7 items-center justify-center rounded-md border border-border bg-muted px-1.5 py-0.5 font-sans text-[11px] font-semibold text-foreground">
    {children}
  </kbd>
);

/**
 * One game on the page: stage on the left, numbers and rules beside it (above
 * and below it on a phone).
 *   stats – [{ label, value }]
 */
const GameLayout = ({ game, stats, actions, stageWidth, children, stageRef }) => (
  <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_19rem] lg:gap-8">
    <div className="min-w-0">
      <div className="mx-auto mb-3 flex items-center gap-6 lg:hidden" style={{ maxWidth: stageWidth }}>
        {stats.map((s) => (
          <p key={s.label} className="text-sm font-medium text-foreground/80">
            {s.label}{" "}
            <span className="text-lg font-bold tabular-nums text-foreground">{s.value}</span>
          </p>
        ))}
        <div className="pointer-events-auto ml-auto flex gap-2">{actions}</div>
      </div>
      <div
        ref={stageRef}
        tabIndex={-1}
        className="pointer-events-auto relative mx-auto overflow-hidden rounded-2xl shadow-lg outline-none"
        style={{ width: "100%", maxWidth: stageWidth }}
      >
        {children}
      </div>
    </div>

    <aside className="pointer-events-auto flex flex-col gap-6 self-start rounded-2xl bg-card p-5 shadow-sm">
      <div className="hidden lg:block">
        <dl className="flex gap-8">
          {stats.map((s) => (
            <div key={s.label}>
              <dt className="text-sm text-muted-foreground">{s.label}</dt>
              <dd className="text-3xl font-bold tabular-nums text-foreground">{s.value}</dd>
            </div>
          ))}
        </dl>
        <div className="mt-4 flex gap-2">{actions}</div>
      </div>

      <div>
        <h2 className="mb-3 text-base font-semibold text-foreground">How to play</h2>
        <ul className="space-y-2.5 text-sm leading-relaxed text-muted-foreground">
          {game.rules.map((rule) => (
            <li key={rule}>{rule}</li>
          ))}
        </ul>
      </div>

      <div className="hidden space-y-2 lg:block">
        {game.keys.map(({ keys, does }) => (
          <p key={does} className="flex items-center gap-2 text-sm text-muted-foreground">
            {keys.map((k) => (
              <Key key={k}>{k}</Key>
            ))}
            {does}
          </p>
        ))}
      </div>
    </aside>
  </div>
);

export const SideButton = ({ icon, children, ...props }) => (
  <button
    type="button"
    className="inline-flex h-10 items-center gap-2 whitespace-nowrap rounded-lg border border-border bg-card px-3 text-sm font-medium text-foreground transition-colors hover:bg-muted disabled:cursor-not-allowed disabled:opacity-50"
    {...props}
  >
    <Icon name={icon} size={15} />
    {children}
  </button>
);

/** Start / pause / result screens for games that use useGame. */
export const RoundOverlay = ({ game, round, resultLine, onStart, onExit }) => {
  if (round.status === "ready")
    return (
      <StageOverlay>
        <h2 className="text-2xl font-bold">{game.name}</h2>
        <p className="mb-5 mt-2 text-sm text-white/85">{game.goal}</p>
        <StageButton icon="Play" onClick={onStart} autoFocus>
          Play
        </StageButton>
      </StageOverlay>
    );
  if (round.status === "paused")
    return (
      <StageOverlay>
        <h2 className="mb-5 text-2xl font-bold">Paused</h2>
        <StageButton icon="Play" onClick={round.resume} autoFocus>
          Continue
        </StageButton>
      </StageOverlay>
    );
  if (round.status === "over")
    return (
      <StageOverlay>
        <p className="text-sm text-white/85">
          {round.isNewBest ? "New best score!" : `Best so far: ${round.best}`}
        </p>
        <p className="my-1 text-6xl font-bold tabular-nums">{round.score}</p>
        <p className="mb-5 text-sm text-white/85">{resultLine}</p>
        <div className="flex flex-col items-center gap-1">
          <StageButton icon="RotateCcw" onClick={onStart} autoFocus>
            Play again
          </StageButton>
          <StageButton quiet onClick={onExit}>
            All games
          </StageButton>
        </div>
      </StageOverlay>
    );
  return null;
};

export const RoundActions = ({ round, onStart }) => (
  <>
    {round.status === "paused" ? (
      <SideButton icon="Play" onClick={round.resume}>
        Continue
      </SideButton>
    ) : (
      <SideButton icon="Pause" onClick={round.pause} disabled={round.status !== "playing"}>
        Pause
      </SideButton>
    )}
    <SideButton icon="RotateCcw" onClick={onStart} disabled={round.status === "ready"}>
      Restart
    </SideButton>
  </>
);

export default GameLayout;
