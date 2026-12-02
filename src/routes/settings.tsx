import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import {
  Copy,
  Download,
  ExternalLink,
  FileSpreadsheet,
  LogOut,
  Send,
  UserPlus,
} from "lucide-react";
import { toast } from "sonner";
import { AppShell, SectionTitle, errorMessage } from "@/components/app/AppShell";
import { Field, btnCls, btnGhostCls, inputCls } from "@/components/app/AuthCard";
import { Avatar, LanguagePicker } from "@/components/app/Controls";
import { excelDownloadUrl, sheetUrl } from "@/lib/google";
import { InviteEmailError, InviteShareError, actions, session, useStore } from "@/lib/store";
import { useT } from "@/lib/i18n";

export const Route = createFileRoute("/settings")({
  head: () => ({
    meta: [
      { title: "Settings · Together" },
      {
        name: "description",
        content: "Your profile, language, household sheet and partner invite.",
      },
      { property: "og:title", content: "Settings · Together" },
      {
        property: "og:description",
        content: "Your profile, language, household sheet and partner invite.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: SettingsPage,
});

const card = "rounded-3xl bg-card p-5 shadow-card";
const linkBtn = `${btnGhostCls} w-full justify-start`;

function SettingsPage() {
  const t = useT();
  return (
    <AppShell area="home" title={t("Settings")}>
      <Settings />
    </AppShell>
  );
}

function Settings() {
  const { me, partner, members, householdName, account, mode, fileId, fileTitle } = useStore();
  const navigate = useNavigate();
  const t = useT();
  if (!me || !account) return null;

  return (
    <>
      {!partner && <InviteSection />}

      <SectionTitle>{t("You")}</SectionTitle>
      <div className={`${card} space-y-4`}>
        <NameForm
          id="my-name"
          label={t("Your name")}
          initial={me.name}
          onSave={(v) => actions.updateName(v)}
        />
        <p className="text-muted-foreground">
          {t("Signed in as {email}", { email: account.email })}
        </p>
      </div>

      <SectionTitle>{t("Household")}</SectionTitle>
      <div className={`${card} space-y-5`}>
        <NameForm
          id="hh-name"
          label={t("Name of your household")}
          initial={householdName}
          onSave={(v) => actions.renameHousehold(v)}
        />
        <ul className="space-y-2">
          {members.map((m) => (
            <li
              key={m.email}
              className="flex items-center gap-3 rounded-2xl bg-muted/60 px-4 py-3 text-lg"
            >
              <Avatar name={m.name} />
              <span className="min-w-0 flex-1 truncate font-semibold">
                {m.name}
                {m.email === me.email ? ` (${t("you")})` : ""}
              </span>
            </li>
          ))}
        </ul>
      </div>

      <SectionTitle>{t("Language")}</SectionTitle>
      <div className={card}>
        <LanguagePicker />
      </div>

      {mode === "google" && fileId && (
        <>
          <SectionTitle>{t("Your sheet")}</SectionTitle>
          <div className={`${card} space-y-3`}>
            <p className="flex items-center gap-2 text-lg font-semibold">
              <FileSpreadsheet className="size-5 text-primary" aria-hidden /> {fileTitle}
            </p>
            <p className="text-muted-foreground">
              {t(
                "All your data is in this Google Sheet. You can open it, edit it, or download it as Excel at any time.",
              )}
            </p>
            <a className={linkBtn} href={sheetUrl(fileId)} target="_blank" rel="noreferrer">
              <ExternalLink className="size-5" aria-hidden /> {t("Open in Google Sheets")}
            </a>
            <a className={linkBtn} href={excelDownloadUrl(fileId)} target="_blank" rel="noreferrer">
              <Download className="size-5" aria-hidden /> {t("Download as Excel")}
            </a>
            <button
              type="button"
              className={linkBtn}
              onClick={() => {
                session.switchFile();
                void navigate({ to: "/welcome" });
              }}
            >
              <FileSpreadsheet className="size-5" aria-hidden /> {t("Use another sheet")}
            </button>
          </div>
        </>
      )}

      <button
        type="button"
        className={`${btnGhostCls} mt-8 w-full`}
        onClick={() => {
          session.signOut();
          void navigate({ to: "/login" });
        }}
      >
        <LogOut className="size-5" aria-hidden />{" "}
        {mode === "demo" ? t("Leave the demo") : t("Sign out")}
      </button>
    </>
  );
}

function InviteSection() {
  const { mode, fileId } = useStore();
  const t = useT();
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState<string | null>(null);
  const [manual, setManual] = useState(false);
  const [emailError, setEmailError] = useState<InviteEmailError | null>(null);
  const link = actions.inviteLink();

  // Back from Google's "allow sending email" page: finish the invitation without another tap.
  useEffect(() => {
    let pending: string | null = null;
    try {
      pending = sessionStorage.getItem("together-invite");
      sessionStorage.removeItem("together-invite");
    } catch {
      /* fine */
    }
    if (pending) {
      setEmail(pending);
      send(pending);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function invite(e: FormEvent) {
    e.preventDefault();
    send(email);
  }
  function send(to: string) {
    setBusy(true);
    setEmailError(null);
    // No await before this call: Google may need to open its permission popup from this tap.
    actions
      .invitePartner(to)
      .then(() => setSent(to.trim()))
      .catch((err: unknown) => {
        if (err instanceof InviteShareError) setManual(true);
        if (err instanceof InviteEmailError) setEmailError(err);
        else toast.error(errorMessage(err));
      })
      .finally(() => setBusy(false));
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      toast.success(t("Link copied"));
    } catch {
      toast.error(t("Couldn't copy. Press and hold the link to copy it."));
    }
  }

  return (
    <div className="rounded-3xl bg-foreground p-5 text-background">
      <div className="flex items-start gap-3">
        <UserPlus className="mt-1 size-7 shrink-0" aria-hidden />
        <div>
          <p className="text-xl font-extrabold">{t("Invite your partner")}</p>
          <p className="text-lg opacity-80">
            {t("They'll see the same lists and balance as you.")}
          </p>
        </div>
      </div>

      {mode === "demo" ? (
        <p className="mt-4">
          {t("Invites work once you use your own Google Sheet (not the demo).")}
        </p>
      ) : manual ? (
        <div className="mt-4 space-y-3">
          <Step>
            1.{" "}
            {t(
              "Open your sheet, tap Share and add their Google email as Editor. Untick “Notify people”.",
            )}
          </Step>
          {fileId && (
            <a
              className={`${btnGhostCls} w-full`}
              href={sheetUrl(fileId)}
              target="_blank"
              rel="noreferrer"
            >
              <ExternalLink className="size-5" aria-hidden /> {t("Open in Google Sheets")}
            </a>
          )}
          <Step>2. {t("Send them the app link:")}</Step>
          <button type="button" className={`${btnGhostCls} w-full`} onClick={() => void copy()}>
            <Copy className="size-5" aria-hidden /> {t("Copy link")}
          </button>
        </div>
      ) : sent ? (
        <div className="mt-4 space-y-3">
          <Step>
            {t(
              "Invitation sent to {email}. They open the email, tap Open Together and sign in with that Google account.",
              { email: sent },
            )}
          </Step>
          <button
            type="button"
            onClick={() => void copy()}
            className="min-h-11 w-full font-semibold underline underline-offset-4 opacity-80"
          >
            {t("No email? Copy the link instead")}
          </button>
        </div>
      ) : (
        <form onSubmit={invite} className="mt-4 space-y-3">
          <label htmlFor="partner-email" className="sr-only">
            {t("Their Google email")}
          </label>
          <input
            id="partner-email"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="send"
            type="email"
            inputMode="email"
            className={`${inputCls} text-foreground`}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder={t("Their Google email")}
            autoComplete="off"
          />
          <button
            className="inline-flex min-h-14 w-full items-center justify-center gap-2 rounded-2xl bg-background text-lg font-bold text-foreground disabled:opacity-60"
            disabled={busy || !email.trim()}
          >
            <Send className="size-5" aria-hidden /> {t("Send invitation")}
          </button>
          {emailError && (
            <div role="alert" className="space-y-3 rounded-2xl bg-card p-4 text-foreground">
              <p className="text-lg font-semibold">{errorMessage(emailError)}</p>
              {emailError.fixUrl && (
                <a
                  className={`${btnCls} w-full`}
                  href={emailError.fixUrl}
                  target="_blank"
                  rel="noreferrer"
                >
                  <ExternalLink className="size-5" aria-hidden /> {t("Fix it in Google Cloud")}
                </a>
              )}
              <button type="button" className={`${btnGhostCls} w-full`} onClick={() => void copy()}>
                <Copy className="size-5" aria-hidden /> {t("Copy link instead")}
              </button>
              {emailError.detail && (
                <p className="text-sm break-words text-muted-foreground">
                  {t("Google said:")} {emailError.detail.trim()}
                </p>
              )}
            </div>
          )}
          <p className="text-sm opacity-70">
            {t(
              "The invitation comes from your Gmail. It also gives them access to your household sheet, where the app keeps your data.",
            )}
          </p>
        </form>
      )}
    </div>
  );
}

function Step({ children }: { children: ReactNode }) {
  return <p className="rounded-2xl bg-card px-4 py-3 text-lg text-foreground">{children}</p>;
}

function NameForm({
  id,
  label,
  initial,
  onSave,
}: {
  id: string;
  label: string;
  initial: string;
  onSave: (v: string) => void;
}) {
  const t = useT();
  const [value, setValue] = useState(initial);
  const changed = value.trim() !== initial && value.trim() !== "";
  function submit(e: FormEvent) {
    e.preventDefault();
    if (!value.trim()) {
      toast.error(t("The name can't be empty."));
      return;
    }
    try {
      onSave(value);
      toast.success(t("Saved"));
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }
  return (
    <form onSubmit={submit}>
      <Field id={id} label={label}>
        <div className="flex gap-2">
          <input
            id={id}
            autoCapitalize="words"
            enterKeyHint="done"
            className={inputCls}
            value={value}
            onChange={(e) => setValue(e.target.value)}
            autoComplete="off"
          />
          {changed && <button className={`${btnCls} shrink-0`}>{t("Save")}</button>}
        </div>
      </Field>
    </form>
  );
}
