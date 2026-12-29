import React, { useState } from "react";
import {
  ALL_HOLIDAYS,
  HOLIDAY_YEARS,
  getHolidays,
  holidayIcon,
  parseHolidayDate,
  toDateKey,
} from "../utils/holidays";

const daysUntil = (iso, todayKey) =>
  Math.round((parseHolidayDate(iso) - parseHolidayDate(todayKey)) / 86400000);

const countdown = (days) =>
  days === 0 ? "Today" : days === 1 ? "Tomorrow" : `In ${days} days`;

/** The year's company holidays. Clicking one opens its month in the calendar. */
const HolidayList = ({ onOpenDate }) => {
  const today = toDateKey(new Date());
  const next = ALL_HOLIDAYS.find((h) => h.date >= today);
  // Late in December everything this year is over, so open on the next one's year.
  const [year, setYear] = useState(
    next ? Number(next.date.slice(0, 4)) : HOLIDAY_YEARS[HOLIDAY_YEARS.length - 1],
  );
  const holidays = getHolidays(year);

  return (
    <section className="relative mt-6" aria-label="Company holidays">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-lg font-semibold text-foreground">Holidays {year}</h3>
          <p className="text-sm text-muted-foreground">
            {holidays.length} holidays. Click one to see it in the calendar.
          </p>
        </div>
        <div role="group" aria-label="Year" className="inline-flex rounded-xl border border-border bg-card p-1">
          {HOLIDAY_YEARS.map((y) => (
            <button
              key={y}
              type="button"
              aria-pressed={y === year}
              onClick={() => setYear(y)}
              className={`rounded-lg px-4 py-1.5 text-sm font-medium transition-colors ${
                y === year ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {y}
            </button>
          ))}
        </div>
      </div>

      <ul className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
        {holidays.map((h) => {
          const date = parseHolidayDate(h.date);
          const isNext = h.date === next?.date;
          const isPast = h.date < today;
          return (
            <li key={h.date}>
              <button
                type="button"
                onClick={() => onOpenDate(h.date)}
                className={`relative flex h-full w-full flex-col items-center rounded-2xl border bg-card px-3 pb-4 pt-5 text-center transition duration-200 hover:-translate-y-0.5 hover:shadow-elevation-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                  isNext ? "border-primary" : "border-border"
                }`}
              >
                {isNext && (
                  <span className="absolute right-2 top-2 rounded-full bg-primary px-2 py-0.5 text-[11px] font-semibold text-primary-foreground">
                    {countdown(daysUntil(h.date, today))}
                  </span>
                )}
                <img
                  src={holidayIcon(h)}
                  alt=""
                  width="72"
                  height="72"
                  loading="lazy"
                  className={`h-[72px] w-[72px] object-contain ${isPast ? "opacity-50" : ""}`}
                />
                <span className="mt-3 text-sm font-semibold leading-snug text-foreground">{h.name}</span>
                <span className="mt-0.5 text-[13px] text-muted-foreground">
                  {date.toLocaleDateString("en-GB", { day: "numeric", month: "short" })},{" "}
                  {date.toLocaleDateString("en-GB", { weekday: "long" })}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
};

export default HolidayList;
