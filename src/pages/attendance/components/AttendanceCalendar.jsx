import FullCalendar from "@fullcalendar/react";
import { getHolidayEvents, getHoliday, holidayIcon } from "../utils/holidays";
import HolidayList from "./HolidayList";
import dayGridPlugin from "@fullcalendar/daygrid";
import { useMemo, useState, useRef, useEffect } from "react";

const TYPE_CONFIG = {
  Leave: {
    bg: "#F3E8FF",
    border: "#7C3AED",
    text: "#6D28D9",
    dot: "#7C3AED",
    label: "Leave",
    icon: "🏖️",
    light: "#FAF5FF",
  },
  "Short Leave": {
    bg: "#FEF3C7",
    border: "#F59E0B",
    text: "#B45309",
    dot: "#F59E0B",
    label: "Short Leave",
    icon: "⏱️",
    light: "#FFFBEB",
  },
  SLC: {
    bg: "#DBEAFE",
    border: "#0EA5E9",
    text: "#0369A1",
    dot: "#0EA5E9",
    label: "Overtime",
    icon: "💼",
    light: "#F0F9FF",
  },
  "Half Day": {
    bg: "#FBCFE8",
    border: "#EC4899",
    text: "#9D174D",
    dot: "#EC4899",
    label: "Half Leave",
    icon: "🕐",
    light: "#FDF2F8",
  },
};

const PopoverCard = ({ event, position, onClose }) => {
  const [isVisible, setIsVisible] = useState(false);

  useEffect(() => {
    setIsVisible(true);
  }, []);

  if (!event) return null;
  const item = event.extendedProps;
  const cfg = TYPE_CONFIG[item.requestType] || TYPE_CONFIG["Leave"];

  return (
    <div
      style={{
        position: "fixed",
        top: position.y,
        left: position.x,
        zIndex: 9999,
        background: "var(--color-popover)",
        backdropFilter: "blur(12px)",
        WebkitBackdropFilter: "blur(12px)",
        borderRadius: 16,
        border: `1.5px solid ${cfg.border}20`,
        boxShadow: `0 20px 50px rgba(0, 0, 0, 0.28), 
                    0 0 1px rgba(0, 0, 0, 0.12)`,
        padding: "20px 24px",
        minWidth: 300,
        animation: isVisible
          ? "popInSmooth 0.35s cubic-bezier(0.34, 1.56, 0.64, 1)"
          : "none",
      }}
    >
      <style>{`
        @keyframes popInSmooth {
          0% {
            opacity: 0;
            transform: scale(0.88) translateY(-12px);
          }
          100% {
            opacity: 1;
            transform: scale(1) translateY(0);
          }
        }
      `}</style>

      {/* Header with type badge */}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "flex-start",
          marginBottom: 16,
          gap: 12,
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 10,
            flex: 1,
          }}
        >
          <div
            style={{
              width: 44,
              height: 44,
              borderRadius: 11,
              background: cfg.bg,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: 22,
              border: `2px solid ${cfg.border}40`,
            }}
          >
            {cfg.icon}
          </div>
          <span
            style={{
              background: cfg.light,
              color: cfg.text,
              border: `1.5px solid ${cfg.border}50`,
              borderRadius: 8,
              padding: "6px 12px",
              fontSize: 12,
              fontWeight: 700,
              letterSpacing: 0.4,
              textTransform: "uppercase",
              whiteSpace: "nowrap",
            }}
          >
            {cfg.label}
          </span>
        </div>
        <button
          onClick={onClose}
          style={{
            background: "transparent",
            border: "none",
            cursor: "pointer",
            color: "var(--color-muted-foreground)",
            fontSize: 20,
            padding: "2px 6px",
            lineHeight: 1,
            borderRadius: 6,
            transition: "all 0.2s ease",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            flexShrink: 0,
          }}
          onMouseEnter={(e) => {
            e.target.style.color = cfg.border;
            e.target.style.background = cfg.light;
          }}
          onMouseLeave={(e) => {
            e.target.style.color = "var(--color-muted-foreground)";
            e.target.style.background = "transparent";
          }}
        >
          ✕
        </button>
      </div>

      {/* Title */}
      <p
        style={{
          fontWeight: 700,
          fontSize: 15,
          color: "var(--color-foreground)",
          margin: "0 0 14px",
          lineHeight: 1.5,
          letterSpacing: "-0.01em",
        }}
      >
        {item.name}
      </p>

      {/* Divider */}
      <div
        style={{
          height: "1px",
          background: `linear-gradient(90deg, transparent, ${cfg.border}30, transparent)`,
          marginBottom: 14,
        }}
      />

      {/* Details Grid */}
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          gap: 10,
        }}
      >
        {[
          [
            "Date",
            new Date(item.startDate + "T00:00:00").toLocaleDateString("en-GB", {
              day: "numeric",
              month: "short",
              year: "numeric",
            }),
          ],
          ["Status", item.status],
          ["Requested by", item.createdByName],
          ["Assigned to", item.assignedUserName],
        ].map(([k, v], idx) => (
          <div
            key={k}
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              animation: isVisible
                ? `fadeInRight 0.35s ease ${0.05 + idx * 0.05}s both`
                : "none",
              gap: 12,
            }}
          >
            <style>{`
              @keyframes fadeInRight {
                from {
                  opacity: 0;
                  transform: translateX(-8px);
                }
                to {
                  opacity: 1;
                  transform: translateX(0);
                }
              }
            `}</style>
            <span
              style={{
                fontSize: 12,
                color: "var(--color-muted-foreground)",
                fontWeight: 600,
                whiteSpace: "nowrap",
              }}
            >
              {k}
            </span>
            <span
              style={{
                fontSize: 12,
                fontWeight: 700,
                color: k === "Status" ? "var(--color-success)" : "var(--color-foreground)",
                textAlign: "right",
              }}
            >
              {v}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
};

const AttendanceCalendar = ({
  attendanceData,
  onDateChange,
  onCloseCalendar,
}) => {
  const [popover, setPopover] = useState(null);
  const calRef = useRef(null);
  const cardRef = useRef(null);

  // Company holidays ride along as background events: they tint the day
  // without taking an event row, so attendance still shows normally.
  const holidayEvents = useMemo(() => getHolidayEvents(), []);

  const events = useMemo(() => {
    if (!attendanceData) return holidayEvents;
    const attendanceEvents = attendanceData.map((item) => {
      const cfg = TYPE_CONFIG[item.requestType] || {};
      return {
        id: item.id,
        title: item.requestType,
        date: item.startDate,
        backgroundColor: cfg.bg || "var(--color-muted)",
        borderColor: cfg.border || "var(--color-border)",
        textColor: cfg.text || "var(--color-foreground)",
        extendedProps: item,
      };
    });
    return [...holidayEvents, ...attendanceEvents];
  }, [attendanceData, holidayEvents]);

  const handleEventClick = (info) => {
    const rect = info.el.getBoundingClientRect();
    const x = Math.min(rect.left, window.innerWidth - 330);
    const y =
      rect.bottom + 12 > window.innerHeight - 250
        ? rect.top - 320
        : rect.bottom + 12;
    setPopover({ event: info.event, position: { x, y } });
  };

  const handleDateClick = () => setPopover(null);

  return (
    <div
      style={{
        fontFamily: "'Segoe UI', 'Helvetica Neue', sans-serif",
        background: "var(--color-background)",
        borderRadius: 16,
        padding: "28px 24px",
        position: "relative",
      }}
      onClick={(e) => {
        if (popover && !e.target.closest(".fc-event")) setPopover(null);
      }}
    >
      {/* Subtle background gradient */}
      <div
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          right: 0,
          height: "300px",
          background: "linear-gradient(135deg, #F0F9FF 0%, #FDF2F8 100%)",
          opacity: 0.4,
          pointerEvents: "none",
          zIndex: 0,
        }}
      />

      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Segoe+UI:wght@400;500;600;700&display=swap');

        .fc {
          font-family: 'Segoe UI', 'Helvetica Neue', sans-serif !important;
        }

        /* Toolbar */
        .fc .fc-toolbar {
          padding: 20px 24px 16px;
          margin-bottom: 0;
          display: flex;
          align-items: center;
          justify-content: space-between;
          background: var(--color-card);
          border-bottom: 1px solid var(--color-border);
          gap: 12px;
        }

        .fc .fc-toolbar-title {
          font-size: 22px !important;
          font-weight: 700 !important;
          color: var(--color-foreground) !important;
          letter-spacing: -0.01em;
          margin: 0 !important;
        }

        .fc .fc-button {
          background: var(--color-card) !important;
          border: 1px solid var(--color-border) !important;
          color: var(--color-foreground) !important;
          border-radius: 10px !important;
          font-size: 13px !important;
          font-weight: 600 !important;
          padding: 8px 14px !important;
          box-shadow: 0 1px 3px rgba(0, 0, 0, 0.05) !important;
          transition: all 0.2s ease !important;
          cursor: pointer;
        }

        .fc .fc-button:hover {
          border-color: #D1D5DB !important;
          box-shadow: 0 4px 12px rgba(0, 0, 0, 0.08) !important;
          transform: translateY(-1px);
        }

        .fc .fc-button:active {
          transform: translateY(0);
        }

        .fc .fc-button:focus {
          box-shadow: 0 0 0 3px rgba(124, 58, 237, 0.1) !important;
          border-color: #7C3AED !important;
        }

        .fc .fc-today-button {
            text-transform: capitalize;
          background: linear-gradient(135deg, #7C3AED 0%, #6D28D9 100%) !important;
          border-color: transparent !important;
          color: #fff !important;
          font-weight: 700 !important;
          box-shadow: 0 4px 15px rgba(124, 58, 237, 0.3) !important;
        }

        .fc .fc-today-button:hover {
          box-shadow: 0 8px 25px rgba(124, 58, 237, 0.4) !important;
          transform: translateY(-2px);
        }

        .fc .fc-button-group {
          gap: 6px;
          display: flex;
        }

        /* Column headers */
        .fc .fc-col-header-cell {
          padding: 12px 0 !important;
          background: var(--color-muted);
          border-color: var(--color-border) !important;
        }

        .fc .fc-col-header-cell-cushion {
          font-size: 12px !important;
          font-weight: 700 !important;
          color: var(--color-muted-foreground) !important;
          text-transform: uppercase !important;
          letter-spacing: 0.05em !important;
          text-decoration: none !important;
        }

        /* Day cells */
        .fc .fc-daygrid-day {
          transition: all 0.25s ease;
          border-radius: 12px;
          border: 1px solid var(--color-border) !important;
          background: var(--color-card);
          position: relative;
        }

        /* Company holidays — a warm saffron day, with the festival name
           printed under the date. Painted on the cell rather than added as an
           event, so a busy day's "+2 more" can never hide it. */
        .fc .fc-daygrid-day.is-holiday {
          background: linear-gradient(
            160deg,
            rgba(234, 88, 12, 0.13) 0%,
            rgba(234, 88, 12, 0.05) 60%,
            var(--color-card) 100%
          ) !important;
          border-color: rgba(234, 88, 12, 0.35) !important;
        }

        .fc .fc-daygrid-day.is-holiday .fc-daygrid-day-number {
          color: #c2410c !important;
          font-weight: 700 !important;
        }

        .fc .fc-daygrid-day.is-holiday::after {
          content: attr(data-holiday);
          position: absolute;
          left: 8px;
          right: 8px;
          bottom: 6px;
          font-size: 10px;
          font-weight: 600;
          line-height: 1.2;
          color: #c2410c;
          text-align: left;
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
          pointer-events: none;
        }

        /* The festival's picture, opposite the date number. */
        .fc .fc-daygrid-day.is-holiday::before {
          content: "";
          position: absolute;
          top: 5px;
          left: 6px;
          width: 38px;
          height: 38px;
          background: var(--holiday-icon) center / contain no-repeat;
          pointer-events: none;
        }

        @media (max-width: 640px) {
          .fc .fc-toolbar {
            padding: 14px 12px 12px;
            gap: 6px;
          }
          .fc .fc-toolbar-title {
            font-size: 15px !important;
            text-align: center;
          }
          .fc .fc-toolbar .fc-button {
            padding: 6px 9px !important;
          }
          .fc .fc-daygrid-day.is-holiday::before {
            top: 32px;
            left: calc(50% - 13px);
            width: 26px;
            height: 26px;
          }
          .fc .fc-daygrid-day.is-holiday::after {
            left: 2px;
            right: 2px;
            bottom: 3px;
            font-size: 8.5px;
            text-align: center;
          }
        }

        [data-mode="dark"] .fc .fc-daygrid-day.is-holiday .fc-daygrid-day-number,
        [data-mode="dark"] .fc .fc-daygrid-day.is-holiday::after {
          color: #fdba74 !important;
        }

        /* The background event itself adds nothing once the cell is tinted. */
        .fc .holiday-bg {
          background: transparent !important;
        }

        /* The cell already prints the name; this was a faint second copy. */
        .fc .holiday-bg > * {
          display: none !important;
        }

        .fc .fc-daygrid-day:hover {
          background: var(--color-muted);
          border-color: #D1D5DB !important;
          transform: translateY(-2px);
          box-shadow: 0 8px 16px rgba(124, 58, 237, 0.12);
        }

        .fc .fc-daygrid-day-number {
          font-size: 14px !important;
          font-weight: 600 !important;
          color: var(--color-foreground) !important;
          padding: 8px 10px !important;
          text-decoration: none !important;
        }

        .fc .fc-day-other .fc-daygrid-day-number {
          color: #D1D5DB !important;
        }

        .fc .fc-day-today {

          background: linear-gradient(135deg, #F3E8FF 0%, #FCE7F3 100%) !important;
          border: 2px solid #7C3AED !important;
          box-shadow: inset 0 0 0 1px rgba(124, 58, 237, 0.2),
                      0 4px 12px rgba(124, 58, 237, 0.15);
          border-radius: 12px;
        }

        .fc .fc-day-today .fc-daygrid-day-number {
          color: #7C3AED !important;
          font-weight: 800 !important;
        }

        /* Events */
        .fc .fc-daygrid-event {
          border-radius: 8px !important;
          padding: 4px 10px !important;
          font-size: 11px !important;
          font-weight: 700 !important;
          border: 1px solid rgba(0, 0, 0, 0.08) !important;
          box-shadow: 0 2px 8px rgba(0, 0, 0, 0.08);
          transition: all 0.2s ease !important;
          cursor: pointer;
          margin: 2px 2px 0 2px !important;
          background-clip: padding-box;
        }

        .fc .fc-daygrid-event:hover {
          transform: scale(1.06) translateY(-2px);
          box-shadow: 0 8px 20px rgba(124, 58, 237, 0.25);
          border-color: rgba(0, 0, 0, 0.12) !important;
        }

        .fc .fc-event-title {
          font-weight: 700 !important;
          font-size: 11px !important;
        }

        /* More link */
        .fc .fc-daygrid-more-link {
          font-size: 11px !important;
          font-weight: 700 !important;
          color: #7C3AED !important;
          margin: 2px 4px !important;
          transition: all 0.2s ease;
        }

        .fc .fc-daygrid-more-link:hover {
          color: #6D28D9 !important;
        }

        /* Popover */
        .fc .fc-popover {
          border-radius: 14px !important;
          border: 1px solid var(--color-border) !important;
          box-shadow: 0 12px 40px rgba(0, 0, 0, 0.1) !important;
          font-family: 'Segoe UI', 'Helvetica Neue', sans-serif !important;
          background: var(--color-card) !important;
        }

        .fc .fc-popover-header {
          background: var(--color-muted) !important;
          border-radius: 14px 14px 0 0 !important;
          font-size: 13px !important;
          font-weight: 700 !important;
          color: var(--color-foreground) !important;
          padding: 12px 16px !important;
          border-bottom: 1px solid var(--color-border) !important;
        }

        .fc .fc-popover-body {
          padding: 8px 0 !important;
        }

        .fc .fc-popover-close {
          color: var(--color-muted-foreground) !important;
          font-size: 16px !important;
        }

        /* Scrollbar */
        .fc-scroller::-webkit-scrollbar {
          width: 6px;
          height: 6px;
        }

        .fc-scroller::-webkit-scrollbar-track {
          background: var(--color-muted);
          border-radius: 10px;
        }

        .fc-scroller::-webkit-scrollbar-thumb {
          background: var(--color-border);
          border-radius: 10px;
          transition: background 0.2s ease;
        }

        .fc-scroller::-webkit-scrollbar-thumb:hover {
          background: var(--color-muted-foreground);
        }

        .calendar-wrapper {
          position: relative;
        }

        .fc-toolbar-chunk {
          display: flex;
          align-items: center;
        }

        .calendar-card {
          background: var(--color-card);
          border-radius: 16px;
          border: 1px solid var(--color-border);
          padding: 0;
          box-shadow: 0 1px 3px rgba(0, 0, 0, 0.05),
                      0 10px 30px rgba(0, 0, 0, 0.06);
          overflow: hidden;
        }

        .header-section {
          padding: 28px 24px 0;
          position: relative;
          z-index: 1;
          animation: slideDown 0.5s ease;
        }

        @keyframes slideDown {
          from {
            opacity: 0;
            transform: translateY(-20px);
          }
          to {
            opacity: 1;
            transform: translateY(0);
          }
        }

        .calendar-card {
          animation: fadeInUp 0.5s ease 0.1s both;
        }

        @keyframes fadeInUp {
          from {
            opacity: 0;
            transform: translateY(20px);
          }
          to {
            opacity: 1;
            transform: translateY(0);
          }
        }
      `}</style>


      {/* Calendar Card */}
      <div ref={cardRef} className="calendar-card scroll-mt-20">
        <div className="calendar-wrapper">
          <FullCalendar
            ref={calRef}
            plugins={[dayGridPlugin]}
            initialView="dayGridMonth"
            events={events}
            headerToolbar={{
              left: "prev,next today",
              center: "title",
              right: "closeBtn",
            }}
            customButtons={{
              closeBtn: {
                text: "✕",
                click: () => {
                  if (onCloseCalendar) onCloseCalendar();
                },
              },
            }}
            height="auto"
            dayMaxEvents={2}
            dayCellClassNames={(arg) =>
              getHoliday(arg.date) ? ["is-holiday"] : []
            }
            dayCellDidMount={(arg) => {
              const holiday = getHoliday(arg.date);
              if (!holiday) return;
              arg.el.setAttribute("title", holiday.name);
              // The name is painted by CSS rather than inserted as an event,
              // so it cannot be pushed under a "+2 more" link.
              arg.el.setAttribute("data-holiday", holiday.name);
              arg.el.style.setProperty("--holiday-icon", `url("${holidayIcon(holiday)}")`);
            }}
            moreLinkClick="popover"
            eventClick={handleEventClick}
            dateClick={handleDateClick}
            datesSet={(arg) => {
              const start = arg.startStr.split("T")[0];
              const end = arg.endStr.split("T")[0];
              onDateChange({
                start,
                end,
              });
            }}
            eventContent={(arg) => {
              const cfg = TYPE_CONFIG[arg.event.extendedProps.requestType];
              return (
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 5,
                    padding: "1px 0",
                    overflow: "hidden",
                  }}
                >
                  <span style={{ fontSize: 10 }}>{cfg?.icon}</span>
                  <span
                    style={{
                      fontSize: 11,
                      fontWeight: 700,
                      whiteSpace: "nowrap",
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      color: cfg?.text,
                    }}
                  >
                    {cfg?.label || arg.event.title}
                  </span>
                </div>
              );
            }}
          />
        </div>
      </div>

      <HolidayList
        onOpenDate={(date) => {
          setPopover(null);
          calRef.current?.getApi().gotoDate(date);
          const calm = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
          cardRef.current?.scrollIntoView({ behavior: calm ? "auto" : "smooth", block: "start" });
        }}
      />

      {/* Popover */}
      {popover && (
        <PopoverCard
          event={popover.event}
          position={popover.position}
          onClose={() => setPopover(null)}
        />
      )}
    </div>
  );
};

export default AttendanceCalendar;