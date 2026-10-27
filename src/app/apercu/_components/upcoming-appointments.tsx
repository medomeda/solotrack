import { UPCOMING_APPOINTMENTS } from "@/mocks/dashboard";

export function UpcomingAppointments() {
  return (
    <ul className="divide-y">
      {UPCOMING_APPOINTMENTS.map((item) => (
        <li key={item.when} className="flex items-baseline justify-between gap-4 py-2.5 first:pt-0 text-sm">
          <div className="min-w-0">
            <p className="font-medium">{item.who}</p>
            <p className="text-muted-foreground">{item.what}</p>
          </div>
          <div className="shrink-0 text-right">
            <p className="tabular-nums">{item.when}</p>
            <p className="text-muted-foreground text-xs">{item.mode}</p>
          </div>
        </li>
      ))}
    </ul>
  );
}
