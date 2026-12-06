import { LogoutButton, Nav } from "@/components/client";

export const dynamic = "force-dynamic";

export default function DashLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="shell">
      <aside className="side">
        <div className="brand">
          <span className="brand-dot" /> JobBot
        </div>
        <Nav />
        <div className="side-foot">
          <LogoutButton />
        </div>
      </aside>
      <main className="main">{children}</main>
    </div>
  );
}
