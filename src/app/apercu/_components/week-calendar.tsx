import { cn } from "@/lib/utils";
import {
  appointmentColor,
  formatHour,
  type MockAppointment,
  TODAY_INDEX,
  WEEK_DAYS,
  WEEK_END_HOUR,
  WEEK_START_HOUR,
} from "@/mocks/appointments";

import { TAG_CLASSES } from "./tag-colors";

const HOURS = Array.from({ length: WEEK_END_HOUR - WEEK_START_HOUR }, (_, index) => WEEK_START_HOUR + index);
const HOUR_HEIGHT = 72;
const SPAN = WEEK_END_HOUR - WEEK_START_HOUR;

/** Semaine en colonnes : chaque rendez-vous est posé à sa place horaire, teinté selon son type. */
export function WeekCalendar({ appointments }: { appointments: readonly MockAppointment[] }) {
  return (
    <div className="overflow-x-auto">
      <div className="min-w-[44rem]">
        <div className="grid grid-cols-[3.5rem_repeat(5,minmax(0,1fr))] border-b">
          <span />
          {WEEK_DAYS.map((day, index) => (
            <p
              key={day.date}
              className={cn(
                "py-2 text-center text-sm",
                index === TODAY_INDEX ? "font-semibold text-foreground" : "text-muted-foreground",
              )}
            >
              {day.short}{" "}
              <span
                className={cn(
                  "inline-flex size-6 items-center justify-center rounded-full tabular-nums",
                  index === TODAY_INDEX && "bg-primary text-primary-foreground",
                )}
              >
                {day.date}
              </span>
            </p>
          ))}
        </div>
        <div className="grid grid-cols-[3.5rem_repeat(5,minmax(0,1fr))]" style={{ height: SPAN * HOUR_HEIGHT }}>
          <div className="relative">
            {HOURS.map((hour) => (
              <span
                key={hour}
                className="absolute right-2 -translate-y-1/2 text-muted-foreground text-xs tabular-nums"
                style={{ top: (hour - WEEK_START_HOUR) * HOUR_HEIGHT }}
              >
                {hour} h
              </span>
            ))}
          </div>
          {WEEK_DAYS.map((day, dayIndex) => (
            <div key={day.date} className={cn("relative border-l", dayIndex === TODAY_INDEX && "bg-accent/40")}>
              {HOURS.map((hour) => (
                <span
                  key={hour}
                  aria-hidden
                  className="absolute inset-x-0 border-t"
                  style={{ top: (hour - WEEK_START_HOUR) * HOUR_HEIGHT }}
                />
              ))}
              {appointments
                .filter((item) => item.day === dayIndex)
                .map((item) => {
                  const classes = TAG_CLASSES[appointmentColor(item.type)];
                  return (
                    <div
                      key={`${item.who}-${item.start}`}
                      className={cn(
                        "absolute inset-x-1 overflow-hidden rounded-md px-2 py-1 text-xs leading-4",
                        classes.pill,
                        item.status === "Passé" && "opacity-60",
                        item.status === "À confirmer" && "border border-current border-dashed",
                      )}
                      style={{
                        top: (item.start - WEEK_START_HOUR) * HOUR_HEIGHT + 1,
                        height: (item.end - item.start) * HOUR_HEIGHT - 2,
                      }}
                    >
                      {item.end - item.start <= 0.5 ? (
                        <span className="block overflow-hidden text-ellipsis whitespace-nowrap">
                          <span className="font-semibold">{item.who}</span> · {formatHour(item.start)}
                        </span>
                      ) : (
                        <>
                          <span className="block font-semibold">{item.who}</span>
                          <span className="block opacity-90">
                            {formatHour(item.start)} · {item.type}
                          </span>
                        </>
                      )}
                    </div>
                  );
                })}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
