import { createFileRoute, Link } from "@tanstack/react-router";
import { useState, type FormEvent, type ReactNode } from "react";
import { Check, ChevronRight, Plus, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/app/AppShell";
import { AREAS, AreaIcon, type Area } from "@/components/app/areas";
import { ChoreRow } from "@/components/app/ChoreRow";
import { actions, errorMessage, unsettledForMonth, useStore } from "@/lib/store";
import { calculateMonthlyBalance } from "@/lib/balance";
import { formatLei } from "@/lib/money";
import { formatDay, monthKey, todayISO } from "@/lib/dates";
import { useT } from "@/lib/i18n";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Together · Today" },
      {
        name: "description",
        content: "Groceries, chores and shared money for couples, in one calm place.",
      },
      { property: "og:title", content: "Together · Today" },
      {
        property: "og:description",
        content: "Groceries, chores and shared money for couples, in one calm place.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: HomePage,
});

function HomePage() {
  const t = useT();
  return (
    <AppShell area="home" title={t("Today")}>
      <Today />
    </AppShell>
  );
}

/** Everything that needs you today, doable right here: tick chores, add to the list, see the balance. */
function Today() {
  const { me, partner, groceries, chores, expenses, settlements, members, userName } = useStore();
  const t = useT();
  if (!me) return null;
  const today = todayISO();
  const mine = chores
    .filter(
      (c) =>
        !c.doneAt && c.dueDate <= today && (c.assigneeId === me.email || c.assigneeId === null),
    )
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  const toBuy = groceries.filter((g) => !g.done);
  const balance = calculateMonthlyBalance(
    unsettledForMonth(expenses, settlements, monthKey()),
    members.map((m) => m.email),
  );
  const money = !partner
    ? null
    : balance.amountBani === 0
      ? t("You're even")
      : balance.debtorId === me.email
        ? t("You owe {name} {amount}", {
            name: userName(balance.creditorId),
            amount: formatLei(balance.amountBani),
          })
        : t("{name} owes you {amount}", {
            name: userName(balance.debtorId),
            amount: formatLei(balance.amountBani),
          });

  return (
    <>
      <p className="text-lg text-muted-foreground">{formatDay(Date.now(), "EEEE, d MMMM")}</p>
      <p className="mt-0.5 text-2xl font-bold">
        {partner
          ? t("Hi {me} & {partner}", { me: me.name, partner: partner.name })
          : t("Hi {name}!", { name: me.name })}
      </p>

      {!partner && (
        <Link
          to="/settings"
          className="mt-5 flex items-center gap-4 rounded-2xl bg-foreground p-4 text-background"
        >
          <UserPlus className="size-6 shrink-0" aria-hidden />
          <span className="min-w-0 flex-1 text-lg font-bold">{t("Invite your partner")}</span>
          <ChevronRight className="size-5 shrink-0" aria-hidden />
        </Link>
      )}

      <Section area="chores" title={t("Your chores for today")} count={mine.length}>
        {mine.length === 0 ? (
          <Calm>{t("Nothing for today.")}</Calm>
        ) : (
          <ul className="space-y-2">
            {mine.slice(0, 5).map((c) => (
              <ChoreRow key={c.id} chore={c} today={today} compact />
            ))}
          </ul>
        )}
        {mine.length > 5 && <More area="chores">{t("{n} more", { n: mine.length - 5 })}</More>}
      </Section>

      <Section area="groceries" title={t("Shopping list")} count={toBuy.length}>
        <QuickAdd />
        {toBuy.length > 0 && (
          <ul className="mt-3 flex flex-wrap gap-2">
            {toBuy.slice(0, 12).map((g) => (
              <li key={g.id}>
                <button
                  type="button"
                  onClick={() => actions.toggleGrocery(g.id)}
                  aria-label={t("Mark “{title}” as done", { title: g.name })}
                  className="inline-flex min-h-11 items-center gap-2 rounded-full bg-card px-3.5 text-lg font-semibold shadow-card"
                >
                  <span className="size-4 rounded-full border-2 border-input" aria-hidden />
                  {g.name}
                  {g.quantity && (
                    <span className="font-normal text-muted-foreground">{g.quantity}</span>
                  )}
                </button>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section area="money" title={t("Shared money this month")}>
        <Link
          to="/expenses"
          className="flex items-center gap-3 rounded-2xl bg-card p-4 shadow-card"
        >
          <span className="min-w-0 flex-1 text-2xl font-bold">
            {money ?? t("Invite your partner to split costs 50/50")}
          </span>
          <ChevronRight className="size-6 text-muted-foreground" aria-hidden />
        </Link>
      </Section>
    </>
  );
}

function Section({
  area,
  title,
  count,
  children,
}: {
  area: Area;
  title: string;
  count?: number;
  children: ReactNode;
}) {
  const t = useT();
  return (
    <section className={cn("mt-8", AREAS[area].cls)} aria-label={title}>
      <div className="mb-3 flex items-center gap-3">
        <AreaIcon area={area} size="sm" />
        <h2 className="min-w-0 flex-1 text-lg font-bold">
          {title}
          {count !== undefined && count > 0 && (
            <span className="ml-2 rounded-full bg-area-soft px-2.5 text-area-ink tabular-nums">
              {count}
            </span>
          )}
        </h2>
        <Link
          to={AREAS[area].to}
          className="min-h-11 content-center px-1 font-semibold text-area-ink"
        >
          {t("Open")}
        </Link>
      </div>
      {children}
    </section>
  );
}

function Calm({ children }: { children: ReactNode }) {
  return (
    <p className="flex items-center gap-2 rounded-2xl bg-area-soft px-4 py-3.5 text-lg font-semibold text-area-ink">
      <Check className="size-5" aria-hidden /> {children}
    </p>
  );
}

function More({ area, children }: { area: Area; children: ReactNode }) {
  return (
    <Link
      to={AREAS[area].to}
      className="mt-2 inline-block min-h-11 content-center font-semibold text-area-ink"
    >
      {children}
    </Link>
  );
}

function QuickAdd() {
  const t = useT();
  const [name, setName] = useState("");
  function add(e: FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    try {
      actions.addGrocery(name, "");
      toast.success(t("Added {name}", { name: name.trim() }));
      setName("");
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }
  return (
    <form onSubmit={add} className="flex gap-2">
      <label htmlFor="quick-grocery" className="sr-only">
        {t("Add to the list")}
      </label>
      <input
        id="quick-grocery"
        value={name}
        onChange={(e) => setName(e.target.value)}
        placeholder={t("Add to the list")}
        autoComplete="off"
        enterKeyHint="done"
        className="h-14 min-w-0 flex-1 rounded-2xl border-2 border-input bg-card px-4 text-lg placeholder:text-muted-foreground focus-visible:border-area focus-visible:outline-none"
      />
      <button
        type="submit"
        aria-label={t("Add item")}
        className="inline-flex size-14 shrink-0 items-center justify-center rounded-2xl bg-area text-white"
      >
        <Plus className="size-7" aria-hidden />
      </button>
    </form>
  );
}
