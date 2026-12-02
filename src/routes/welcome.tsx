import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { FileSpreadsheet, Link2, Plus } from "lucide-react";
import { AuthCard, Field, btnCls, btnGhostCls, inputCls } from "@/components/app/AuthCard";
import { FullScreenLoader } from "@/components/app/AppShell";
import { sheetIdFromLink } from "@/lib/google";
import { errorMessage, session, useBooted, useStore } from "@/lib/store";
import { useT } from "@/lib/i18n";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/welcome")({
  head: () => ({
    meta: [
      { title: "Set up your household · Together" },
      {
        name: "description",
        content: "Start a new household sheet, use your Excel file, or open a sheet you have.",
      },
      { property: "og:title", content: "Set up your household · Together" },
      {
        property: "og:description",
        content: "Start a new household sheet, use your Excel file, or open a sheet you have.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Welcome,
});

type Choice = "new" | "excel" | "link" | null;

function Welcome() {
  const booted = useBooted();
  const { phase, account, error: loadError } = useStore();
  const navigate = useNavigate();
  const t = useT();
  const [choice, setChoice] = useState<Choice>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!booted) return;
    if (phase === "signed-out") void navigate({ to: "/login" });
    if (phase === "ready") void navigate({ to: "/" });
  }, [booted, phase, navigate]);

  if (!booted || phase === "boot" || phase === "loading" || phase === "ready" || !account) {
    return (
      <FullScreenLoader label={phase === "loading" ? t("Opening your household…") : undefined} />
    );
  }

  const run = (p: Promise<unknown>) => {
    setError(null);
    p.catch((e: unknown) => setError(errorMessage(e)));
  };

  if (phase === "error") {
    return (
      <AuthCard
        title={t("That didn't work")}
        subtitle={loadError ?? t("Something went wrong. Please try again.")}
      >
        <button
          type="button"
          className={`${btnCls} w-full`}
          onClick={() => run(session.openLinked())}
        >
          {t("Try again")}
        </button>
        <button
          type="button"
          className={`${btnGhostCls} mt-3 w-full`}
          onClick={() => session.switchFile()}
        >
          {t("Choose a sheet")}
        </button>
        <button
          type="button"
          className={`${btnGhostCls} mt-3 w-full`}
          onClick={() => session.signOut()}
        >
          {t("Use another Google account")}
        </button>
      </AuthCard>
    );
  }

  return (
    <AuthCard
      title={t("Change your sheet")}
      subtitle={t("Your account opens this sheet from now on, on every device.")}
    >
      <div className="space-y-3">
        <Option
          open={choice === "new"}
          onOpen={() => setChoice("new")}
          icon={<Plus className="size-6" aria-hidden />}
          title={t("Start a new empty sheet")}
          text={t("We make a new Google Sheet in your Drive.")}
        >
          <NewForm onSubmit={(name) => run(session.createFile(name))} />
        </Option>
        <Option
          open={choice === "excel"}
          onOpen={() => setChoice("excel")}
          icon={<FileSpreadsheet className="size-6" aria-hidden />}
          title={t("Import from Excel")}
          text={t("We copy it into a Google Sheet in your Drive and add what's missing.")}
        >
          <UploadForm onFile={(f) => run(session.uploadFile(f))} />
        </Option>
        <Option
          open={choice === "link"}
          onOpen={() => setChoice("link")}
          icon={<Link2 className="size-6" aria-hidden />}
          title={t("Open a sheet we already use")}
          text={t("Paste the link of the Google Sheet.")}
        >
          <LinkForm onId={(id) => run(session.openFile(id))} />
        </Option>
      </div>
      {error && (
        <p
          role="alert"
          className="mt-4 rounded-xl bg-destructive/10 px-4 py-3 text-lg font-semibold text-destructive"
        >
          {error}
        </p>
      )}
      <button
        type="button"
        onClick={() => run(session.openLinked())}
        className={`${btnGhostCls} mt-6 w-full`}
      >
        {t("Cancel, keep my current sheet")}
      </button>
    </AuthCard>
  );
}

function Option({
  open,
  onOpen,
  icon,
  title,
  text,
  children,
}: {
  open: boolean;
  onOpen: () => void;
  icon: ReactNode;
  title: string;
  text: string;
  children: ReactNode;
}) {
  return (
    <div
      className={cn(
        "rounded-3xl border-2 bg-card shadow-card",
        open ? "border-primary" : "border-transparent",
      )}
    >
      <button
        type="button"
        onClick={onOpen}
        aria-expanded={open}
        className="flex w-full items-center gap-4 p-5 text-left"
      >
        <span className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-secondary text-primary">
          {icon}
        </span>
        <span>
          <span className="block text-lg font-bold">{title}</span>
          <span className="block text-muted-foreground">{text}</span>
        </span>
      </button>
      {open && <div className="px-5 pb-5">{children}</div>}
    </div>
  );
}

function NewForm({ onSubmit }: { onSubmit: (name: string) => void }) {
  const t = useT();
  const [name, setName] = useState(t("Our home"));
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (name.trim()) onSubmit(name.trim());
  };
  return (
    <form onSubmit={submit} className="space-y-4">
      <Field id="hh-name" label={t("Name of your household")}>
        <input
          id="hh-name"
          className={inputCls}
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
      </Field>
      <button className={`${btnCls} w-full`} disabled={!name.trim()}>
        {t("Create")}
      </button>
    </form>
  );
}

function UploadForm({ onFile }: { onFile: (f: File) => void }) {
  const t = useT();
  const ref = useRef<HTMLInputElement>(null);
  return (
    <>
      <input
        ref={ref}
        type="file"
        accept=".xlsx,.xls,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel,text/csv"
        className="sr-only"
        id="xlsx"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) onFile(f);
        }}
      />
      <button type="button" className={`${btnCls} w-full`} onClick={() => ref.current?.click()}>
        {t("Choose Excel file")}
      </button>
      <p className="mt-3 text-muted-foreground">
        {t(
          "Your file stays as it is. Tabs the app needs (Groceries, Chores, Expenses…) are added next to yours.",
        )}
      </p>
    </>
  );
}

function LinkForm({ onId }: { onId: (id: string) => void }) {
  const t = useT();
  const [link, setLink] = useState("");
  const [err, setErr] = useState<string | null>(null);
  function submit(e: FormEvent) {
    e.preventDefault();
    const id = sheetIdFromLink(link);
    if (!id) return setErr(t("That doesn't look like a Google Sheets link."));
    setErr(null);
    onId(id);
  }
  return (
    <form onSubmit={submit} className="space-y-4">
      <Field id="sheet-link" label={t("Link")}>
        <input
          id="sheet-link"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          className={inputCls}
          value={link}
          onChange={(e) => setLink(e.target.value)}
          placeholder="https://docs.google.com/spreadsheets/d/…"
          autoComplete="off"
        />
      </Field>
      {err && (
        <p role="alert" className="font-semibold text-destructive">
          {err}
        </p>
      )}
      <button className={`${btnCls} w-full`}>{t("Open")}</button>
    </form>
  );
}
