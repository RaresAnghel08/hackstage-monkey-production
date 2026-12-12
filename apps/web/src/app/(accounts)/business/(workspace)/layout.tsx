import { ALERTS, COMPANY } from "@/content/accounts";
import { AlertList } from "./alerts";
import { TopBar } from "./top-bar";

// Brand workspace shell. Alerts belong to the registered company and show on every brand screen.
export default function BusinessWorkspaceLayout({ children }: { children: React.ReactNode }) {
  const now = new Date();
  return (
    <div className="app-brand">
      <TopBar companyName={COMPANY.name} alertCount={ALERTS.length} alerts={<AlertList alerts={ALERTS} companyName={COMPANY.name} now={now} />} />
      {children}
    </div>
  );
}
