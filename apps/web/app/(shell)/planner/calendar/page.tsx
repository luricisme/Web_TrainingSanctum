import { PlannerSwitcher } from "../planner-switcher";
import { CalendarView } from "./calendar-view";

export default function PlannerCalendarPage() {
  return (
    <>
      <div className="text-center">
        <PlannerSwitcher />
      </div>
      <div className="mt-6">
        <CalendarView />
      </div>
    </>
  );
}
