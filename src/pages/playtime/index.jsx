import React, { Suspense, useState } from "react";
import { Helmet } from "react-helmet";
import { useSearchParams } from "react-router-dom";
import Header from "components/ui/Header";
import Sidebar from "components/ui/Sidebar";
import Icon from "components/AppIcon";
import BreakScene from "./components/BreakScene";
import { GAMES } from "./games";
import { readAllBest } from "./bestScores";

// Cover art comes alive only under the pointer, and never for people who ask
// for reduced motion.
const COVER_MOTION = `
@media (prefers-reduced-motion: no-preference) {
  .game-card .cover-turn, .game-card .cover-pen, .game-card .cover-swing { transition: transform 500ms cubic-bezier(.22,1,.36,1); }
  .game-card .cover-mark { transition: stroke-dashoffset 500ms cubic-bezier(.22,1,.36,1); stroke-dashoffset: .72; }
  .game-card:is(:hover, :focus-visible) .cover-turn { transform: rotate(90deg); }
  .game-card:is(:hover, :focus-visible) .cover-mark { stroke-dashoffset: 0; }
  .game-card:is(:hover, :focus-visible) .cover-pen { transform: translate(-6px, 66px); }
  .game-card:is(:hover, :focus-visible) .cover-swing { transform: translateX(-24px); }
}`;

const GameCard = ({ game, best, onOpen }) => {
  const { Cover } = game;
  return (
    <button
      type="button"
      onClick={onOpen}
      className="game-card group pointer-events-auto flex flex-col overflow-hidden rounded-2xl border border-border bg-card text-left shadow-sm transition-shadow hover:shadow-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
    >
      <span className="block aspect-[320/190] w-full overflow-hidden">
        <Cover />
      </span>
      <span className="flex flex-1 flex-col p-5">
        <span className="text-xl font-bold text-foreground">{game.name}</span>
        <span className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{game.goal}</span>
        <span className="mt-3 text-sm text-muted-foreground">
          {game.kind}. {game.length}.
        </span>
        <span className="mt-auto flex items-center justify-between gap-3 pt-5">
          <span className="linearbg-1 inline-flex h-10 items-center gap-2 rounded-lg px-4 text-sm font-semibold text-white">
            <Icon name="Play" size={15} />
            Play
          </span>
          {best > 0 && (
            <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-foreground">
              <Icon name="Trophy" size={15} className="text-amber-500" />
              {game.bestLabel(best)}
            </span>
          )}
        </span>
      </span>
    </button>
  );
};

const Playtime = () => {
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  // The open game lives in the address (?game=tower), so Back returns to the
  // list and a game can be shared as a link.
  const [params, setParams] = useSearchParams();
  const game = GAMES.find((g) => g.id === params.get("game"));
  const exit = () => setParams({});
  const best = game ? {} : readAllBest();

  return (
    <>
      <Helmet>
        <title>{game ? `${game.name} | Playtime` : "Playtime"}</title>
      </Helmet>
      <style>{COVER_MOTION}</style>
      <div className="min-h-screen bg-background">
        <Header
          onMenuToggle={() => setIsSidebarOpen((v) => !v)}
          isSidebarOpen={isSidebarOpen}
        />
        <Sidebar isOpen={isSidebarOpen} onClose={() => setIsSidebarOpen(false)} />

        <BreakScene calm={Boolean(game)} />

        {/* Clicks in the gaps go through to the characters in the scene; the
            bottom padding leaves them in view at the end of the page. */}
        <main className="app-main pointer-events-none relative z-10 pt-16">
          {game ? (
            <div className="p-4 pb-44 lg:px-8 lg:py-6">
              <div className="mb-4 flex items-center gap-3">
                <button
                  type="button"
                  onClick={exit}
                  className="pointer-events-auto inline-flex h-10 items-center gap-2 rounded-lg bg-card px-3 text-sm font-semibold text-foreground shadow-sm transition-colors hover:bg-muted"
                >
                  <Icon name="ArrowLeft" size={16} />
                  All games
                </button>
                <h1 className="text-xl font-bold text-foreground">{game.name}</h1>
              </div>
              <Suspense
                fallback={
                  <p className="py-24 text-center text-sm text-muted-foreground" role="status">
                    Loading {game.name}…
                  </p>
                }
              >
                <game.Component key={game.id} game={game} onExit={exit} />
              </Suspense>
            </div>
          ) : (
            <div className="p-4 pb-48 lg:p-8 lg:pb-48">
              <div className="mb-8 pr-28 sm:pr-44">
                <h1 className="text-4xl font-extrabold tracking-tight text-foreground sm:text-5xl">
                  Playtime
                </h1>
                <p className="mt-2 max-w-xl font-medium text-foreground/80">
                  Take five. The spreadsheet will still be there when you get back.
                </p>
              </div>
              <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3 xl:gap-7">
                {GAMES.map((g) => (
                  <GameCard
                    key={g.id}
                    game={g}
                    best={Number(best[g.id]) || 0}
                    onOpen={() => setParams({ game: g.id })}
                  />
                ))}
              </div>
            </div>
          )}
        </main>
      </div>
    </>
  );
};

export default Playtime;
