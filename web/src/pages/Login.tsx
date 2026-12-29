import React, { useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { ErrorNote } from "../components/Dialog";
import { Logo } from "../components/Logo";
import { StepList } from "../components/StepList";
import { Button, Field, Tabs } from "../components/ui";
import { useAuth } from "../context/AuthContext";
import { formatApiError } from "../lib/api";
import { demoIncidents } from "../lib/quality";
import { useTitle } from "../lib/time";

const GoogleIcon: React.FC = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
    <path
      fill="#4285F4"
      d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
    />
    <path
      fill="#34A853"
      d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
    />
    <path
      fill="#FBBC05"
      d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
    />
    <path
      fill="#EA4335"
      d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
    />
  </svg>
);

const EXAMPLE = demoIncidents[0];
const EXAMPLE_STEP = EXAMPLE.plan.steps.find((s) => s.command.includes("terminate")) ?? EXAMPLE.plan.steps[0];

// A recorded answer from the test run, so the page shows what the product really does
const Example: React.FC = () => (
  <aside aria-label="Example" className="bg-sunken lg:min-h-screen flex items-center px-4 sm:px-10 lg:px-14 py-12">
    <div className="w-full max-w-xl mx-auto space-y-7">
      <div className="space-y-3">
        <p className="font-medium">An alert comes in:</p>
        <pre className="p-4 rounded-lg bg-term text-term-ink text-[13px] font-mono leading-relaxed whitespace-pre-wrap [overflow-wrap:anywhere]">{EXAMPLE.log}</pre>
      </div>
      <div className="space-y-4">
        <p className="font-medium">TraceLine finds this in your runbook:</p>
        <div className="rounded-xl bg-surface border border-line p-4 sm:p-5">
          <StepList steps={[EXAMPLE_STEP]} />
        </div>
      </div>
      <div className="flex flex-wrap gap-x-6 gap-y-2 font-medium">
        <Link to="/demo" className="text-link hover:underline py-1">
          See the full demo, no account needed
        </Link>
        <Link to="/quality" className="text-link hover:underline py-1">
          Test results
        </Link>
      </div>
    </div>
  </aside>
);

export const Login: React.FC = () => {
  const { user, activeTeam, needsTeam, signIn, signUp, signInWithGoogle, signOut, createTeam, joinTeam } = useAuth();
  const navigate = useNavigate();
  // A shared incident link should still open after signing in
  const next = useLocation().state?.from ?? "/war-room";

  const [authMode, setAuthMode] = useState<"signin" | "signup">("signin");
  const [teamMode, setTeamMode] = useState<"create" | "join">("create");

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [teamName, setTeamName] = useState("");
  const [inviteCode, setInviteCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (user && activeTeam && !needsTeam) {
      navigate(next, { replace: true });
    }
  }, [user, activeTeam, needsTeam, navigate, next]);

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      if (authMode === "signin") {
        await signIn(email, password);
      } else {
        await signUp(email, password);
      }
      navigate(next);
    } catch (err: any) {
      setError(formatApiError(err, "Authentication failed."));
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setError(null);
    setLoading(true);
    try {
      await signInWithGoogle();
    } catch (err: any) {
      setError(formatApiError(err, "Google sign-in failed."));
      setLoading(false);
    }
  };

  const handleTeamSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      if (teamMode === "create") {
        await createTeam(teamName);
      } else {
        await joinTeam(inviteCode);
      }
      navigate(next);
    } catch (err: any) {
      setError(formatApiError(err, "Failed to setup workspace."));
    } finally {
      setLoading(false);
    }
  };

  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (!loading) return setSlow(false);
    const timer = setTimeout(() => setSlow(true), 5000);
    return () => clearTimeout(timer);
  }, [loading]);

  const isNew = authMode === "signup";
  const choosingTeam = Boolean(user && needsTeam);
  useTitle(choosingTeam ? "Set up your team" : isNew ? "Create an account" : "Sign in");

  return (
    <div className="min-h-screen grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
      <main className="flex flex-col px-4 sm:px-10 py-6 bg-surface">
        <Logo />
        <div className="flex-1 flex items-center py-12">
          <div className="w-full max-w-sm mx-auto space-y-6">
            <div>
              <h1 className="page-title">
                {choosingTeam ? "Set up your team" : "Fix the outage with the runbook you already wrote"}
              </h1>
              <p className="text-[15px] text-ink-soft leading-relaxed mt-2">
                {choosingTeam
                  ? "Runbooks and incidents belong to a team. Start one, or join with a code."
                  : "Paste an error log. Get the steps, each with its source."}
              </p>
            </div>

            {error && <ErrorNote>{error}</ErrorNote>}

            {choosingTeam ? (
              <>
                <Tabs
                  label="Create or join"
                  value={teamMode}
                  onChange={setTeamMode}
                  options={[
                    { value: "create", label: "Create a team" },
                    { value: "join", label: "Join with a code" },
                  ]}
                />
                <form onSubmit={handleTeamSubmit} className="space-y-5">
                  {teamMode === "create" ? (
                    <Field label="Team name" htmlFor="team-name" hint="You get an invite code to share with your teammates.">
                      <input id="team-name" autoFocus required maxLength={100} placeholder="Payments on-call" value={teamName} onChange={(e) => setTeamName(e.target.value)} className="field" />
                    </Field>
                  ) : (
                    <Field label="Invite code" htmlFor="invite-code" hint="Ask your team leader. They can find it under the team name.">
                      <input
                        id="invite-code"
                        autoFocus
                        required
                        autoComplete="off"
                        placeholder="PAY-7K2M-Q9XD"
                        value={inviteCode}
                        onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
                        className="field font-mono"
                      />
                    </Field>
                  )}
                  <Button type="submit" look="primary" busy={loading} className="w-full">
                    {teamMode === "create" ? "Create team" : "Join team"}
                  </Button>
                </form>
                <p className="text-ink-soft">
                  Signed in as {user?.email}.{" "}
                  <button type="button" onClick={signOut} className="text-link hover:underline">
                    Sign out
                  </button>
                </p>
              </>
            ) : (
              <>
                <Button onClick={handleGoogleSignIn} disabled={loading} className="w-full">
                  <GoogleIcon />
                  Continue with Google
                </Button>
                <div className="flex items-center gap-3 text-[13px] text-ink-faint before:h-px before:flex-1 before:bg-line after:h-px after:flex-1 after:bg-line">
                  or with email
                </div>
                <form onSubmit={handleAuthSubmit} className="space-y-4">
                  <Field label="Email" htmlFor="email">
                    <input id="email" type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} className="field" />
                  </Field>
                  <Field label="Password" htmlFor="password" hint={isNew ? "At least 6 characters." : undefined}>
                    <input
                      id="password"
                      type="password"
                      required
                      minLength={6}
                      maxLength={72}
                      autoComplete={isNew ? "new-password" : "current-password"}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="field"
                    />
                  </Field>
                  <Button type="submit" look="primary" busy={loading} className="w-full">
                    {isNew ? "Create account" : "Sign in"}
                  </Button>
                  {slow && <p role="status" className="text-ink-soft">Waking the server up. This can take a minute.</p>}
                </form>
                <p className="text-ink-soft">
                  {isNew ? "Already have an account?" : "New to TraceLine?"}{" "}
                  <button
                    type="button"
                    onClick={() => {
                      setAuthMode(isNew ? "signin" : "signup");
                      setError(null);
                    }}
                    className="text-link font-medium hover:underline"
                  >
                    {isNew ? "Sign in" : "Create an account"}
                  </button>
                </p>
              </>
            )}
          </div>
        </div>
      </main>
      <Example />
    </div>
  );
};
