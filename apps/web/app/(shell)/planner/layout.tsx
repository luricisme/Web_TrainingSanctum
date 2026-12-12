import { PageHeader } from "../page-header";

/** Planner shell (Story 8.1): the title, then the segment. Each segment places the switcher. */
export default function PlannerLayout({ children }: { children: React.ReactNode }) {
  return (
    <div>
      <div className="text-center">
        <PageHeader title="Planner">Plan your days, then work through them.</PageHeader>
      </div>
      <div className="mt-6">{children}</div>
    </div>
  );
}
