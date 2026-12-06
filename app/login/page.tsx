import { LoginForm } from "@/components/client";

export const dynamic = "force-dynamic";

export default function LoginPage() {
  return (
    <div className="login-wrap">
      <div className="card login stack">
        <div className="brand" style={{ padding: 0 }}>
          <span className="brand-dot" /> JobBot
        </div>
        <p className="muted" style={{ margin: 0 }}>Private dashboard. Sign in to continue.</p>
        <LoginForm />
      </div>
    </div>
  );
}
