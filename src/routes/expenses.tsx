import { createFileRoute, Link } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { addMonths, format, parseISO } from "date-fns";
import {
  ChevronLeft,
  ChevronRight,
  Home,
  Plane,
  ReceiptText,
  ShoppingBasket,
  Tag,
  UserPlus,
  UtensilsCrossed,
  Wallet,
} from "lucide-react";
import { toast } from "sonner";
import {
  AppShell,
  EmptyState,
  SectionTitle,
  errorMessage,
  openAdd,
} from "@/components/app/AppShell";
import { CATEGORY_ICON, ExpenseForm } from "@/components/app/forms";
import { Field, btnCls, inputCls } from "@/components/app/AuthCard";
import { BottomSheet, Confirm, Segmented } from "@/components/app/Controls";
import { SplitBadge } from "@/components/app/ExpenseFields";
import {
  CATEGORIES,
  actions,
  unsettledForMonth,
  useStore,
  type Category,
  type Expense,
  type Split,
} from "@/lib/store";
import { calculateMonthlyBalance } from "@/lib/balance";
import { formatLei, parseLeiToBani } from "@/lib/money";
import { formatDay, friendlyDate, monthKey, monthLabel, shortMonth, todayISO } from "@/lib/dates";
import { useT } from "@/lib/i18n";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/expenses")({
  head: () => ({
    meta: [
      { title: "Money · Together" },
      {
        name: "description",
        content: "Shared and personal costs, split 50/50, settled once a month.",
      },
      { property: "og:title", content: "Money · Together" },
      {
        property: "og:description",
        content: "Shared and personal costs, split 50/50, settled once a month.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: MoneyPage,
});

type View = "overview" | "list";

function MoneyPage() {
  const t = useT();
  const [editing, setEditing] = useState<Expense | null>(null);
  const [month, setMonth] = useState(monthKey());
  const [view, setView] = useState<View>("overview");
  const add = () => openAdd("money");
  return (
    <AppShell area="money" title={t("Money")}>
      <Segmented
        label={t("View")}
        value={view}
        onChange={setView}
        className="mb-4"
        options={[
          { value: "overview", label: t("Overview") },
          { value: "list", label: t("All expenses") },
        ]}
      />
      <MonthPicker month={month} onChange={setMonth} />
      {view === "overview" ? (
        <Overview month={month} onMonth={setMonth} onAdd={add} />
      ) : (
        <ExpenseList month={month} onAdd={add} onEdit={setEditing} />
      )}
      <BottomSheet
        open={editing !== null}
        onOpenChange={(o) => {
          if (!o) setEditing(null);
        }}
        title={t("Change expense")}
        className="area-money"
      >
        {editing && (
          <ExpenseForm key={editing.id} expense={editing} onDone={() => setEditing(null)} />
        )}
      </BottomSheet>
    </AppShell>
  );
}

function MonthPicker({ month, onChange }: { month: string; onChange: (m: string) => void }) {
  const t = useT();
  const shift = (n: number) => onChange(format(addMonths(parseISO(`${month}-01`), n), "yyyy-MM"));
  const isCurrent = month >= monthKey();
  const nav =
    "inline-flex size-12 items-center justify-center rounded-full border-2 border-border bg-card hover:border-input disabled:opacity-30 focus-visible:outline-2 focus-visible:outline-ring";
  return (
    <div className="mb-5 flex items-center justify-between">
      <button
        type="button"
        className={nav}
        onClick={() => shift(-1)}
        aria-label={t("Previous month")}
      >
        <ChevronLeft className="size-6" aria-hidden />
      </button>
      <p className="text-xl font-bold" aria-live="polite">
        {monthLabel(month)}
      </p>
      <button
        type="button"
        className={nav}
        onClick={() => shift(1)}
        disabled={isCurrent}
        aria-label={t("Next month")}
      >
        <ChevronRight className="size-6" aria-hidden />
      </button>
    </div>
  );
}

// ---------------- Overview ----------------

function Overview({
  month,
  onMonth,
  onAdd,
}: {
  month: string;
  onMonth: (m: string) => void;
  onAdd: () => void;
}) {
  const { me, partner, expenses } = useStore();
  const t = useT();
  const [scope, setScope] = useState<"shared" | "mine">("shared");
  if (!me) return null;

  const inScope = (e: Expense) =>
    scope === "shared" ? e.split === "shared" : e.split === "personal" && e.paidBy === me.email;
  const monthItems = expenses.filter((e) => e.date.startsWith(month));
  const sharedTotal = monthItems
    .filter((e) => e.split === "shared")
    .reduce((s, e) => s + e.amountBani, 0);
  const mineTotal = monthItems
    .filter((e) => e.split === "personal" && e.paidBy === me.email)
    .reduce((s, e) => s + e.amountBani, 0);
  const scoped = monthItems.filter(inScope);

  return (
    <>
      <BalanceCard month={month} />

      <dl className="mt-4 grid grid-cols-2 gap-3">
        <Tile label={t("Shared this month")} value={formatLei(sharedTotal)} />
        <Tile label={t("My personal")} value={formatLei(mineTotal)} />
      </dl>

      <SectionTitle>{t("Last 6 months")}</SectionTitle>
      <div className="rounded-3xl bg-card p-5 shadow-card">
        <Segmented
          label={t("Show")}
          value={scope}
          onChange={setScope}
          options={[
            { value: "shared", label: partner ? t("Shared") : t("Household") },
            { value: "mine", label: t("My personal") },
          ]}
          className="mb-4"
        />
        <TrendChart month={month} onMonth={onMonth} filter={inScope} />
      </div>

      <SectionTitle>{t("Where it went in {month}", { month: monthLabel(month) })}</SectionTitle>
      {scoped.length === 0 ? (
        <EmptyState
          icon={<Wallet className="size-8" aria-hidden />}
          title={t("Nothing here yet")}
          text={t("Add an expense and it shows up here.")}
        >
          <button type="button" className={btnCls} onClick={onAdd}>
            {t("Add an expense")}
          </button>
        </EmptyState>
      ) : (
        <CategoryBars expenses={scoped} />
      )}
    </>
  );
}

function Tile({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-3xl bg-card p-4 shadow-card">
      <dt className="font-semibold text-muted-foreground">{label}</dt>
      <dd className="mt-1 text-2xl font-extrabold tabular-nums">{value}</dd>
    </div>
  );
}

function BalanceCard({ month }: { month: string }) {
  const { me, partner, members, expenses, settlements, userName } = useStore();
  const t = useT();
  const [confirmSettle, setConfirmSettle] = useState(false);
  if (!me) return null;

  if (!partner) {
    return (
      <Link
        to="/settings"
        className="flex items-center gap-3 rounded-3xl bg-area-soft p-5 text-lg font-semibold text-area-ink"
      >
        <UserPlus className="size-6 shrink-0" aria-hidden />{" "}
        {t("Invite your partner to split costs 50/50")}
      </Link>
    );
  }

  const balance = calculateMonthlyBalance(
    unsettledForMonth(expenses, settlements, month),
    members.map((m) => m.email),
  );
  const last = settlements
    .filter((s) => s.month === month)
    .sort((a, b) => b.settledAt - a.settledAt)[0];
  const iOwe = balance.debtorId === me.email;
  const sentence =
    balance.amountBani === 0
      ? t("You're even")
      : iOwe
        ? t("You owe {name} {amount}", {
            name: userName(balance.creditorId),
            amount: formatLei(balance.amountBani),
          })
        : t("{name} owes you {amount}", {
            name: userName(balance.debtorId),
            amount: formatLei(balance.amountBani),
          });

  return (
    <div className="rounded-3xl bg-card p-5 shadow-card">
      <p className="font-semibold text-muted-foreground">
        {last ? t("Since you last settled up") : t("Shared balance")}
      </p>
      <p className="mt-1 text-3xl font-extrabold">{sentence}</p>
      {balance.amountBani > 0 && (
        <button
          type="button"
          className={`${btnCls} mt-4 w-full`}
          onClick={() => setConfirmSettle(true)}
        >
          {t("Settle up")}
        </button>
      )}
      {last && last.amountBani > 0 && (
        <p className="mt-3 text-muted-foreground">
          {t("Settled on {day}: {from} paid {to} {amount}", {
            day: formatDay(last.settledAt, "d MMM"),
            from: last.fromId === me.email ? t("You") : userName(last.fromId),
            to: last.toId === me.email ? t("you") : userName(last.toId),
            amount: formatLei(last.amountBani),
          })}
        </p>
      )}
      <Confirm
        open={confirmSettle}
        onOpenChange={setConfirmSettle}
        title={t("Settle up?")}
        text={
          iOwe
            ? t("Confirm you paid {name} {amount}. The balance goes back to zero.", {
                name: userName(balance.creditorId),
                amount: formatLei(balance.amountBani),
              })
            : t("Confirm {name} paid you {amount}. The balance goes back to zero.", {
                name: userName(balance.debtorId),
                amount: formatLei(balance.amountBani),
              })
        }
        confirmLabel={t("Yes, we're settled")}
        onConfirm={() => {
          try {
            actions.settleMonth(month, {
              amountBani: balance.amountBani,
              fromId: balance.debtorId,
              toId: balance.creditorId,
            });
            toast.success(t("All square!"));
          } catch (e) {
            toast.error(errorMessage(e));
          }
        }}
      />
    </div>
  );
}

/** Six monthly bars, one series. Tap a bar to open that month. */
function TrendChart({
  month,
  onMonth,
  filter,
}: {
  month: string;
  onMonth: (m: string) => void;
  filter: (e: Expense) => boolean;
}) {
  const { expenses } = useStore();
  const t = useT();
  const end = parseISO(`${month}-01`);
  const months = Array.from({ length: 6 }, (_, i) => format(addMonths(end, i - 5), "yyyy-MM"));
  const totals = months.map((m) =>
    expenses.filter((e) => e.date.startsWith(m) && filter(e)).reduce((s, e) => s + e.amountBani, 0),
  );
  const max = Math.max(...totals, 1);
  const current = monthKey();

  return (
    <>
      <div className="grid h-44 grid-cols-6 items-end gap-2 border-b border-border" aria-hidden>
        {months.map((m, i) => {
          const selected = m === month;
          const future = m > current;
          return (
            <button
              key={m}
              type="button"
              tabIndex={-1}
              disabled={future}
              onClick={() => onMonth(m)}
              className="group flex h-full flex-col items-center justify-end gap-1"
            >
              {selected && (
                <span className="rounded-md bg-foreground px-1.5 py-0.5 text-xs font-bold whitespace-nowrap text-background tabular-nums">
                  {formatLei(totals[i]!).replace(/[.,]\d\d lei$/, " lei")}
                </span>
              )}
              <span
                className={cn(
                  "w-full max-w-10 rounded-t-[4px] transition-colors",
                  selected ? "bg-area" : "bg-area/35 group-hover:bg-area/60",
                )}
                style={{ height: totals[i] ? `${Math.max(3, (totals[i]! / max) * 78)}%` : "0%" }}
              />
            </button>
          );
        })}
      </div>
      <div
        className="mt-2 grid grid-cols-6 gap-2 text-center text-sm font-semibold text-muted-foreground"
        aria-hidden
      >
        {months.map((m) => (
          <span key={m} className={cn(m === month && "text-foreground")}>
            {shortMonth(m)}
          </span>
        ))}
      </div>
      <ul className="sr-only">
        {months.map((m, i) => (
          <li key={m}>
            {monthLabel(m)}: {formatLei(totals[i]!)}
          </li>
        ))}
      </ul>
      <p className="mt-3 text-sm text-muted-foreground">{t("Tap a month to see it.")}</p>
    </>
  );
}

function CategoryBars({ expenses }: { expenses: Expense[] }) {
  const t = useT();
  const total = expenses.reduce((s, e) => s + e.amountBani, 0);
  const rows = CATEGORIES.map((c) => ({
    c,
    sum: expenses.filter((e) => e.category === c).reduce((s, e) => s + e.amountBani, 0),
  }))
    .filter((r) => r.sum > 0)
    .sort((a, b) => b.sum - a.sum);
  const max = rows[0]?.sum ?? 1;
  return (
    <ul className="space-y-4 rounded-3xl bg-card p-5 shadow-card">
      {rows.map(({ c, sum }) => {
        const Icon = CATEGORY_ICON[c];
        return (
          <li key={c} className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3">
            <span className="flex size-10 items-center justify-center rounded-xl bg-area-soft text-area-ink">
              <Icon className="size-5" aria-hidden />
            </span>
            <div>
              <div className="flex justify-between gap-2 font-semibold">
                <span>{t(c)}</span>
                <span className="tabular-nums">
                  {formatLei(sum)}{" "}
                  <span className="font-normal text-muted-foreground">
                    · {Math.round((sum / total) * 100)}%
                  </span>
                </span>
              </div>
              <div className="mt-1.5 h-2.5 rounded-full bg-muted">
                <div
                  className="h-2.5 rounded-full bg-area"
                  style={{ width: `${Math.max(3, (sum / max) * 100)}%` }}
                />
              </div>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

// ---------------- List ----------------

function ExpenseList({
  month,
  onAdd,
  onEdit,
}: {
  month: string;
  onAdd: () => void;
  onEdit: (e: Expense) => void;
}) {
  const { me, expenses, settlements, who } = useStore();
  const t = useT();
  const items = expenses
    .filter((e) => e.date.startsWith(month))
    .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt);
  const unsettled = new Set(unsettledForMonth(expenses, settlements, month).map((e) => e.id));
  if (!me) return null;
  if (items.length === 0) {
    return (
      <EmptyState
        icon={<Wallet className="size-8" aria-hidden />}
        title={t("Nothing spent yet")}
        text={t("Add what you spend and the app keeps the 50/50 balance for you.")}
      >
        <button type="button" className={btnCls} onClick={onAdd}>
          {t("Add an expense")}
        </button>
      </EmptyState>
    );
  }
  const days = [...new Set(items.map((e) => e.date))];
  return (
    <>
      {days.map((d) => (
        <section key={d} aria-label={friendlyDate(d)}>
          <SectionTitle>{friendlyDate(d)}</SectionTitle>
          <ul className="space-y-2">
            {items
              .filter((e) => e.date === d)
              .map((e) => {
                const Icon = CATEGORY_ICON[e.category];
                const settled = e.split === "shared" && !unsettled.has(e.id);
                return (
                  <li key={e.id}>
                    <button
                      type="button"
                      onClick={() => onEdit(e)}
                      className={cn(
                        "grid w-full grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 rounded-2xl bg-card px-4 py-3 text-left shadow-card hover:bg-muted/50 focus-visible:outline-2 focus-visible:outline-ring",
                        settled && "opacity-60",
                      )}
                    >
                      <span className="flex size-11 items-center justify-center rounded-xl bg-area-soft text-area-ink">
                        <Icon className="size-5" aria-hidden />
                      </span>
                      <span className="min-w-0">
                        <span className="block truncate text-lg font-semibold">
                          {e.description || t(e.category)}
                        </span>
                        <span className="mt-0.5 flex flex-wrap items-center gap-2 text-muted-foreground">
                          {e.paidBy === me.email
                            ? t("Paid by you")
                            : t("Paid by {name}", { name: who(e.paidBy) })}
                          <SplitBadge split={e.split} isPrivate={e.private} />
                          {settled && <span>· {t("settled")}</span>}
                        </span>
                      </span>
                      <span className="text-lg font-bold tabular-nums">
                        {formatLei(e.amountBani)}
                      </span>
                    </button>
                  </li>
                );
              })}
          </ul>
        </section>
      ))}
    </>
  );
}
