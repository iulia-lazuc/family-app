import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { ShieldCheck } from "lucide-react";
import { btnCls, btnGhostCls } from "@/components/app/AuthCard";
import { FullScreenLoader } from "@/components/app/AppShell";
import { AREAS } from "@/components/app/areas";
import { LanguagePicker } from "@/components/app/Controls";
import { googleConfigured } from "@/lib/google";
import { errorMessage, rememberedEmail, session, useBooted, useStore } from "@/lib/store";
import { useT } from "@/lib/i18n";

export const Route = createFileRoute("/login")({
  validateSearch: (s: Record<string, unknown>): { join?: string; error?: string } => ({
    ...(typeof s["join"] === "string" ? { join: s["join"] } : {}),
    ...(typeof s["error"] === "string" ? { error: s["error"] } : {}),
  }),
  head: () => ({
    meta: [
      { title: "Sign in · Together" },
      {
        name: "description",
        content:
          "Groceries, chores and shared money for couples. Your data stays in your own Google Sheet.",
      },
      { property: "og:title", content: "Sign in · Together" },
      {
        property: "og:description",
        content:
          "Groceries, chores and shared money for couples. Your data stays in your own Google Sheet.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: LoginPage,
});

function LoginPage() {
  const { join, error: authError } = Route.useSearch();
  const booted = useBooted();
  const { phase } = useStore();
  const navigate = useNavigate();
  const t = useT();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const remembered = booted ? rememberedEmail() : undefined;

  useEffect(() => {
    if (phase === "ready") void navigate({ to: "/" });
    if (phase === "error") void navigate({ to: "/welcome" });
  }, [phase, navigate]);

  function google() {
    setError(null);
    setBusy(true);
    // No await before this call: Safari only opens the Google popup straight from a tap.
    session
      .signIn(join)
      .catch((e: unknown) => setError(errorMessage(e)))
      .finally(() => setBusy(false));
  }

  if (phase === "loading" || phase === "boot" || !booted)
    return <FullScreenLoader label={t("Opening your household…")} />;

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col px-6 pt-[calc(2.5rem+env(safe-area-inset-top))] pb-8">
      <p className="text-[2.75rem] leading-none font-extrabold tracking-tight">Together</p>
      <p className="mt-4 text-xl text-muted-foreground">
        {t("Groceries, chores and shared money for the two of you.")}
      </p>

      <ul className="mt-8 grid grid-cols-3 gap-2" aria-hidden>
        {(["groceries", "chores", "money"] as const).map((a) => {
          const Icon = AREAS[a].icon;
          return (
            <li
              key={a}
              className={`${AREAS[a].cls} flex aspect-square flex-col justify-between rounded-3xl bg-area p-3 text-white`}
            >
              <Icon className="size-7" />
              <span className="text-base font-bold">{t(AREAS[a].label)}</span>
            </li>
          );
        })}
      </ul>

      <div className="mt-10 space-y-3">
        <button
          type="button"
          className={`${btnCls} w-full`}
          onClick={google}
          disabled={busy || !booted || !googleConfigured()}
        >
          <GoogleLogo />
          {remembered ? t("Continue as {email}", { email: remembered }) : t("Continue with Google")}
        </button>
        <button
          type="button"
          className={`${btnGhostCls} w-full`}
          onClick={() => session.startDemo()}
          disabled={!booted}
        >
          {t("Try the demo")}
        </button>
      </div>
      <p className="mt-3 text-center text-muted-foreground">
        {t("Invited by your partner? Open the link they sent you.")}
      </p>
      {authError && !error && (
        <p
          role="alert"
          className="mt-4 rounded-xl bg-amber-100 px-4 py-3 text-lg font-semibold text-amber-900"
        >
          {t("Sign-in didn't finish. Please try again.")}
        </p>
      )}
      {error && (
        <p
          role="alert"
          className="mt-4 rounded-xl bg-destructive/10 px-4 py-3 text-lg font-semibold text-destructive"
        >
          {error}
        </p>
      )}
      {booted && !googleConfigured() && (
        <p className="mt-4 rounded-xl bg-amber-100 px-4 py-3 text-amber-900">
          {t("Google sign-in isn't set up yet. The demo works already.")}
        </p>
      )}
      <p className="mt-6 flex gap-3 text-muted-foreground">
        <ShieldCheck className="mt-0.5 size-5 shrink-0" aria-hidden />
        {t(
          "Your data lives in a Google Sheet in your own Drive, made for you when you first sign in. This app doesn't store anything.",
        )}
      </p>
      <div className="mt-auto pt-10">
        <LanguagePicker />
      </div>
    </main>
  );
}

function GoogleLogo() {
  return (
    <span className="flex size-7 items-center justify-center rounded-full bg-white" aria-hidden>
      <svg viewBox="0 0 48 48" className="size-5">
        <path
          fill="#EA4335"
          d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.6 5.4 2.6 13.3l7.9 6.1C12.4 13.7 17.7 9.5 24 9.5z"
        />
        <path
          fill="#4285F4"
          d="M46.1 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.4c-.5 2.9-2.2 5.3-4.6 6.9l7.4 5.7c4.3-4 6.9-9.9 6.9-17.1z"
        />
        <path
          fill="#FBBC05"
          d="M10.5 28.6c-.5-1.4-.8-2.9-.8-4.6s.3-3.2.8-4.6l-7.9-6.1C.9 16.6 0 20.2 0 24s.9 7.4 2.6 10.7l7.9-6.1z"
        />
        <path
          fill="#34A853"
          d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.4-5.7c-2.1 1.4-4.8 2.3-8.5 2.3-6.3 0-11.6-4.2-13.5-10l-7.9 6.1C6.6 42.6 14.6 48 24 48z"
        />
      </svg>
    </span>
  );
}
