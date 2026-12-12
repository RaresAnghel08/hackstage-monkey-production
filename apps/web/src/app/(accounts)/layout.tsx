import "../_ui/tokens.css";
import "../_ui/ui.css";

// Creator and brand account screens. The .app class scopes design-rules.md tokens away from the landing page.
export default function AccountsLayout({ children }: { children: React.ReactNode }) {
  return <div className="app">{children}</div>;
}
