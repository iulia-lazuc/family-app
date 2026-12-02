import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { AuthCard, btnCls } from "@/components/app/AuthCard";
import { FullScreenLoader } from "@/components/app/AppShell";
import { errorMessage, session, useBooted, useStore } from "@/lib/store";
import { useT } from "@/lib/i18n";

/** Invite link: /join/<sheet id>. Your partner shares the sheet with you, then sends this link. */
export const Route = createFileRoute("/join/$code")({
  head: () => ({
    meta: [
      { title: "You're invited · Together" },
      { name: "description", content: "Join your partner's household on Together." },
      { property: "og:title", content: "You're invited · Together" },
      { property: "og:description", content: "Join your partner's household on Together." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: Join,
});

function Join() {
  const { code } = Route.useParams();
  const booted = useBooted();
  const { phase, account, fileId } = useStore();
  const navigate = useNavigate();
  const t = useT();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (phase === "ready" && fileId === code) void navigate({ to: "/" });
    if (phase === "error") void navigate({ to: "/welcome" });
  }, [phase, fileId, code, navigate]);

  if (!booted || phase === "loading" || phase === "boot") return <FullScreenLoader />;

  function join() {
    setError(null);
    setBusy(true);
    const run = account && phase !== "signed-out" ? session.openFile(code) : session.signIn(code);
    run.catch((e: unknown) => setError(errorMessage(e))).finally(() => setBusy(false));
  }

  return (
    <AuthCard
      title={t("You're invited")}
      subtitle={t("Your partner wants to run your home together with you.")}
    >
      <ol className="mb-6 space-y-2 text-lg">
        <li>1. {t("Sign in with the Google account they shared the sheet with.")}</li>
        <li>2. {t("That's it. You'll both see the same lists.")}</li>
      </ol>
      <button type="button" className={`${btnCls} w-full`} onClick={join} disabled={busy}>
        {account ? t("Join as {email}", { email: account.email }) : t("Continue with Google")}
      </button>
      {error && (
        <p
          role="alert"
          className="mt-4 rounded-xl bg-destructive/10 px-4 py-3 text-lg font-semibold text-destructive"
        >
          {error}
        </p>
      )}
    </AuthCard>
  );
}
