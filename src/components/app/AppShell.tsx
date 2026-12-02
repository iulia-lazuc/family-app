import { Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState, type ReactNode } from "react";
import { CloudOff, Loader2, Plus, Settings } from "lucide-react";
import { toast } from "sonner";
import { errorMessage, session, useBooted, useStore } from "@/lib/store";
import { useT } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { AREAS, AreaIcon, type Area } from "./areas";
import { BottomSheet, Segmented } from "./Controls";
import { ChoreForm, ExpenseForm, GroceryAddForm } from "./forms";

export { errorMessage };

export function FullScreenLoader({ label }: { label?: string | undefined }) {
  const t = useT();
  return (
    <div
      role="status"
      className="flex min-h-dvh flex-col items-center justify-center gap-3 px-8 text-center text-muted-foreground"
    >
      <Loader2
        className="size-8 animate-spin text-primary motion-reduce:animate-none"
        aria-hidden
      />
      <span className="text-lg">{label ?? t("Loading…")}</span>
    </div>
  );
}

type AddKind = "groceries" | "chores" | "money";

let openAddSheet: ((k: AddKind) => void) | null = null;
/** Opens the central add sheet from anywhere (e.g. an empty state's button). */
export const openAdd = (k: AddKind) => openAddSheet?.(k);

/**
 * Screens for a signed-in person: a quiet header in the area's color, the content, and a tab bar
 * with one "+" in the middle that adds anything (pre-set to the screen you're on).
 */
export function AppShell({
  subtitle,
  area,
  title,
  children,
}: {
  area: Area;
  title: string;
  subtitle?: string;
  children: ReactNode;
}) {
  const booted = useBooted();
  const { phase, reconnect, mode } = useStore();
  const navigate = useNavigate();
  const t = useT();
  const [adding, setAdding] = useState<AddKind | null>(null);
  useEffect(() => {
    openAddSheet = setAdding;
    return () => {
      openAddSheet = null;
    };
  }, []);

  useEffect(() => {
    if (!booted) return;
    if (phase === "signed-out") void navigate({ to: "/login" });
    else if (phase === "choose-file" || phase === "error") void navigate({ to: "/welcome" });
  }, [booted, phase, navigate]);

  if (!booted || phase !== "ready")
    return (
      <FullScreenLoader label={phase === "loading" ? t("Opening your household…") : undefined} />
    );

  return (
    <div className={cn("mx-auto flex min-h-dvh max-w-lg flex-col", AREAS[area].cls)}>
      {mode === "demo" && (
        <p className="bg-foreground px-5 py-2 pt-[calc(0.5rem+env(safe-area-inset-top))] text-center text-sm font-semibold text-background">
          {t("Demo: try anything, nothing is saved.")}
        </p>
      )}
      {reconnect && (
        <button
          type="button"
          onClick={() => session.reconnect().catch((e: unknown) => toast.error(errorMessage(e)))}
          className="flex items-center justify-center gap-2 bg-amber-100 px-5 py-3 font-semibold text-amber-900"
        >
          <CloudOff className="size-5" aria-hidden />{" "}
          {t("Not connected to your sheet. Tap to reconnect.")}
        </button>
      )}
      <header
        className={cn(
          "sticky top-0 z-10 flex items-center gap-3 bg-background px-5 pb-3",
          mode === "demo" ? "pt-4" : "pt-[calc(1rem+env(safe-area-inset-top))]",
        )}
      >
        {area !== "home" && <AreaIcon area={area} />}
        <div className="min-w-0 flex-1">
          {subtitle && <p className="text-base text-muted-foreground">{subtitle}</p>}
          <h1 className="truncate text-[1.75rem] leading-tight font-extrabold tracking-tight">
            {title}
          </h1>
        </div>
        <Link
          to="/settings"
          aria-label={t("Settings")}
          className="inline-flex size-12 items-center justify-center rounded-full text-muted-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring"
        >
          <Settings className="size-6" aria-hidden />
        </Link>
      </header>

      <main className="flex-1 px-5 pt-1 pb-36">{children}</main>

      <nav
        aria-label={t("Main")}
        className="hide-when-typing fixed inset-x-0 bottom-0 z-20 border-t border-border bg-card pb-[env(safe-area-inset-bottom)]"
      >
        <ul className="mx-auto grid max-w-lg grid-cols-5 items-center">
          <Tab area="home" current={area} />
          <Tab area="groceries" current={area} />
          <li className="flex justify-center">
            <button
              type="button"
              onClick={() => setAdding(area === "home" ? "groceries" : area)}
              aria-label={t("Add")}
              className="-mt-6 inline-flex size-16 items-center justify-center rounded-full bg-foreground text-background shadow-lg ring-4 ring-background focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              <Plus className="size-8" aria-hidden />
            </button>
          </li>
          <Tab area="chores" current={area} />
          <Tab area="money" current={area} />
        </ul>
      </nav>

      <AddSheet kind={adding} setKind={setAdding} />
    </div>
  );
}

function Tab({ area, current }: { area: Area; current: Area }) {
  const t = useT();
  const { icon: Icon, label, to, cls } = AREAS[area];
  const active = area === current;
  return (
    <li className={cls}>
      <Link
        to={to}
        aria-current={active ? "page" : undefined}
        className={cn(
          "flex min-h-16 flex-col items-center justify-center gap-1 text-[0.8rem] font-semibold",
          active ? "text-area-ink" : "text-muted-foreground",
        )}
      >
        <span
          className={cn(
            "flex h-8 w-12 items-center justify-center rounded-full",
            active && "bg-area-soft",
          )}
        >
          <Icon className="size-6" aria-hidden />
        </span>
        {t(label)}
      </Link>
    </li>
  );
}

/** One place to add anything. The type follows the screen you came from and can be switched. */
function AddSheet({
  kind,
  setKind,
}: {
  kind: AddKind | null;
  setKind: (k: AddKind | null) => void;
}) {
  const t = useT();
  const titles: Record<AddKind, string> = {
    groceries: t("Add to the list"),
    chores: t("New chore"),
    money: t("New expense"),
  };
  return (
    <BottomSheet
      open={kind !== null}
      onOpenChange={(o) => {
        if (!o) setKind(null);
      }}
      title={kind ? titles[kind] : ""}
      hideTitle
      className={kind ? AREAS[kind].cls : undefined}
    >
      {kind && (
        <>
          <Segmented
            label={t("What do you want to add?")}
            value={kind}
            onChange={setKind}
            className="mb-6 [&>button]:flex-1 [&>button]:justify-center"
            options={(["groceries", "chores", "money"] as const).map((k) => ({
              value: k,
              label: t(k === "groceries" ? "Item" : k === "chores" ? "Chore" : "Expense"),
            }))}
          />
          {kind === "groceries" && (
            <>
              <GroceryAddForm autoFocus />
              <button
                type="button"
                onClick={() => setKind(null)}
                className="mt-6 min-h-14 w-full rounded-2xl border-2 border-border bg-card text-lg font-bold"
              >
                {t("Done")}
              </button>
            </>
          )}
          {kind === "chores" && <ChoreForm chore={null} onDone={() => setKind(null)} />}
          {kind === "money" && <ExpenseForm expense={null} onDone={() => setKind(null)} />}
        </>
      )}
    </BottomSheet>
  );
}

export function EmptyState({
  icon,
  title,
  text,
  children,
}: {
  icon: ReactNode;
  title: string;
  text?: string;
  children?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center rounded-3xl border-2 border-dashed border-border px-6 py-12 text-center">
      <div className="mb-4 flex size-16 items-center justify-center rounded-2xl bg-area-soft text-area-ink">
        {icon}
      </div>
      <p className="text-xl font-bold">{title}</p>
      {text && <p className="mt-1 max-w-xs text-lg text-muted-foreground">{text}</p>}
      {children && <div className="mt-5">{children}</div>}
    </div>
  );
}

/** Section heading with an optional count, e.g. "To buy (3)". */
export function SectionTitle({ children, count }: { children: ReactNode; count?: number }) {
  return (
    <h2 className="mt-8 mb-3 flex items-center gap-2 text-lg font-bold">
      {children}
      {count !== undefined && (
        <span className="rounded-full bg-muted px-2.5 text-base font-semibold text-muted-foreground tabular-nums">
          {count}
        </span>
      )}
    </h2>
  );
}
