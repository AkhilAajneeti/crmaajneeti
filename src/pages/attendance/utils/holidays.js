// Company holiday calendar.
//
// Transcribed from the HR sheet "Aajneeti Connect Limited – 2026 Holidays".
// Every weekday printed on that sheet was checked against the real calendar
// before this list was committed; all eleven matched. 2027 is from the sheet
// "Holiday Calendar 2027" (ten holidays), checked the same way.
//
// `icon` names a picture in public/assets/holidays, taken from the 2027 sheet.
//
// To add next year: append a HOLIDAYS[year] block. Dates are ISO (yyyy-mm-dd)
// and local — never parse them with `new Date("yyyy-mm-dd")`, which reads as
// UTC and lands on the previous evening in IST. Use parseHolidayDate below.
export const HOLIDAYS = {
  2026: [
    { date: "2026-01-01", name: "New Year's Day", icon: "new-year" },
    { date: "2026-01-26", name: "Republic Day", icon: "republic-day" },
    { date: "2026-03-04", name: "Holi", icon: "holi" },
    { date: "2026-08-15", name: "Independence Day", icon: "republic-day" },
    { date: "2026-08-28", name: "Rakshabandhan", icon: "raksha-bandhan" },
    { date: "2026-09-04", name: "Janmashtami", icon: "janmashtami" },
    { date: "2026-10-02", name: "Mahatma Gandhi Jayanti", icon: "gandhi-jayanti" },
    { date: "2026-10-20", name: "Dussehra", icon: "dussehra" },
    { date: "2026-11-08", name: "Diwali", icon: "diwali" },
    { date: "2026-11-09", name: "Govardhan Puja", icon: "govardhan-puja" },
    { date: "2026-11-10", name: "Bhai Dooj", icon: "diwali" },
  ],
  2027: [
    { date: "2027-01-01", name: "New Year", icon: "new-year" },
    { date: "2027-01-26", name: "Republic Day", icon: "republic-day" },
    { date: "2027-03-22", name: "Holi", icon: "holi" },
    { date: "2027-04-15", name: "Ram Navami", icon: "ram-navami" },
    { date: "2027-08-17", name: "Raksha Bandhan", icon: "raksha-bandhan" },
    { date: "2027-08-25", name: "Janmashtami", icon: "janmashtami" },
    { date: "2027-10-02", name: "Gandhi Jayanti", icon: "gandhi-jayanti" },
    { date: "2027-10-09", name: "Dussehra", icon: "dussehra" },
    { date: "2027-10-29", name: "Diwali", icon: "diwali" },
    { date: "2027-10-30", name: "Govardhan Puja", icon: "govardhan-puja" },
  ],
};

/** Every holiday across all known years, flattened. */
export const ALL_HOLIDAYS = Object.values(HOLIDAYS).flat();

/** Holidays for one year, or an empty list for a year we have no sheet for. */
export const getHolidays = (year) => HOLIDAYS[year] || [];

export const HOLIDAY_YEARS = Object.keys(HOLIDAYS).map(Number);

export const holidayIcon = (holiday) => `/assets/holidays/${holiday.icon}.webp`;

// Date-keyed lookup, built once.
const HOLIDAY_BY_DATE = ALL_HOLIDAYS.reduce((map, holiday) => {
  map[holiday.date] = holiday;
  return map;
}, {});

/** Local midnight for an ISO date, avoiding the UTC shift. */
export const parseHolidayDate = (iso) => {
  const [y, m, d] = String(iso).split("-").map(Number);
  return new Date(y, m - 1, d);
};

/** The yyyy-mm-dd key for a Date, in local time. */
export const toDateKey = (value) => {
  const d = value instanceof Date ? value : new Date(value);
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${month}-${day}`;
};

/** The holiday on a given date, or undefined. Accepts a Date or a date key. */
export const getHoliday = (value) =>
  HOLIDAY_BY_DATE[typeof value === "string" ? value : toDateKey(value)];

export const isHoliday = (value) => Boolean(getHoliday(value));

/**
 * Holidays as FullCalendar background events. `display: "background"` tints
 * the day without taking a row, so attendance events still show normally;
 * the name rides along in extendedProps for the day-cell label.
 */
export const getHolidayEvents = () =>
  ALL_HOLIDAYS.map((holiday) => ({
    id: `holiday-${holiday.date}`,
    title: holiday.name,
    start: holiday.date,
    allDay: true,
    display: "background",
    backgroundColor: "rgba(234,88,12,0.12)",
    classNames: ["holiday-bg"],
    extendedProps: { isHoliday: true, holidayName: holiday.name },
  }));
