/** The add/edit forms, shared by the central "+" sheet and the edit sheets on each screen. */
import { useMemo, useRef, useState, type FormEvent } from "react";
import {
  Check,
  Home,
  Plane,
  Plus,
  ReceiptText,
  ShoppingBasket,
  Tag,
  UtensilsCrossed,
} from "lucide-react";
import { toast } from "sonner";
import { Field, btnCls, inputCls } from "./AuthCard";
import { Confirm, Segmented } from "./Controls";
import { Group, MoneyFields } from "./ExpenseFields";
import {
  CATEGORIES,
  splitQuantity,
  actions,
  errorMessage,
  unsettledForMonth,
  useStore,
  type Category,
  type Chore,
  type Expense,
  type Split,
} from "@/lib/store";
import { addDaysISO, friendlyDate, todayISO } from "@/lib/dates";
import { formatLei, parseLeiToBani } from "@/lib/money";
import { REPEAT_LABEL, type Repeat } from "@/lib/recurrence";
import { useT } from "@/lib/i18n";
import { cn } from "@/lib/utils";

export const CATEGORY_ICON: Record<Category, typeof Tag> = {
  Groceries: ShoppingBasket,
  Home,
  Bills: ReceiptText,
  "Going out": UtensilsCrossed,
  Travel: Plane,
  Other: Tag,
};

/** Keeps the main button visible at the bottom of a sheet while the form scrolls. */
const stickyFooter =
  "sticky -bottom-[calc(1rem+env(safe-area-inset-bottom))] z-10 -mx-5 bg-background px-5 pt-3 pb-[calc(1rem+env(safe-area-inset-bottom))]";

const errorBox = "rounded-xl bg-destructive/10 px-4 py-3 text-lg font-semibold text-destructive";

// ---------------- Groceries ----------------

/** Things you bought before (from past receipts), most frequent first, minus what's already on the list. */
function useSuggestions() {
  const { expenses, groceries } = useStore();
  return useMemo(() => {
    const onList = new Set(groceries.filter((g) => !g.done).map((g) => g.name.toLowerCase()));
    const count = new Map<string, { name: string; n: number }>();
    const bump = (raw: string) => {
      const name = raw.trim().replace(/…$/, "");
      if (!name || name.length > 30) return;
      const k = name.toLowerCase();
      const c = count.get(k);
      count.set(k, { name: c?.name ?? name, n: (c?.n ?? 0) + 1 });
    };
    // Receipts saved with "Done shopping" list the items, comma-separated; other notes aren't items.
    expenses
      .filter((e) => e.category === "Groceries" && e.description.includes(","))
      .forEach((e) => e.description.split(",").forEach(bump));
    groceries.forEach((g) => bump(g.name));
    return [...count.entries()]
      .filter(([k]) => !onList.has(k))
      .sort((a, b) => b[1].n - a[1].n)
      .slice(0, 10)
      .map(([, v]) => v.name);
  }, [expenses, groceries]);
}

/** Stays open after adding, so a whole list can be typed in one go. */
export function GroceryAddForm({
  autoFocus,
  withSuggestions = true,
}: {
  autoFocus?: boolean;
  withSuggestions?: boolean;
}) {
  const t = useT();
  const [name, setName] = useState("");
  const ref = useRef<HTMLInputElement>(null);

  function add(e: FormEvent) {
    e.preventDefault();
    if (!name.trim()) {
      ref.current?.focus();
      return;
    }
    try {
      const item = splitQuantity(name);
      actions.addGrocery(item.name, item.quantity);
      toast.success(t("Added {name}", { name: item.name }));
      setName("");
      ref.current?.focus();
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }

  return (
    <div className="space-y-4">
      <form onSubmit={add} className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
        <label htmlFor="g-name" className="sr-only">
          {t("What do you need?")}
        </label>
        <input
          id="g-name"
          autoCapitalize="sentences"
          ref={ref}
          className={inputCls}
          placeholder={t("e.g. 2 Milk")}
          value={name}
          onChange={(e) => setName(e.target.value)}
          autoComplete="off"
          autoFocus={autoFocus}
          enterKeyHint="done"
        />
        <button type="submit" aria-label={t("Add item")} className={`${btnCls} w-14 px-0`}>
          <Plus className="size-7" aria-hidden />
        </button>
      </form>
      {withSuggestions && <GrocerySuggestions />}
    </div>
  );
}

export function GrocerySuggestions() {
  const t = useT();
  const suggestions = useSuggestions();
  return (
    <>
      {suggestions.length > 0 && (
        <div>
          <p className="mb-2 font-semibold text-muted-foreground">
            {t("Bought before, tap to add")}
          </p>
          <div className="flex flex-wrap gap-2">
            {suggestions.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => {
                  actions.addGrocery(s, "");
                  toast.success(t("Added {name}", { name: s }));
                }}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-full border-2 border-dashed border-input bg-card px-3.5 font-semibold hover:border-area hover:bg-area-soft"
              >
                <Plus className="size-4 text-area-ink" aria-hidden /> {s}
              </button>
            ))}
          </div>
        </div>
      )}
    </>
  );
}

// ---------------- Chores ----------------

const REPEATS: Repeat[] = ["none", "daily", "weekly", "monthly"];

export function ChoreForm({ chore, onDone }: { chore: Chore | null; onDone: () => void }) {
  const { me, partner } = useStore();
  const t = useT();
  const today = todayISO();
  const [title, setTitle] = useState(chore?.title ?? "");
  const [assignee, setAssignee] = useState<string>(
    chore ? (chore.assigneeId ?? "anyone") : (me?.email ?? "anyone"),
  );
  const [dueDate, setDueDate] = useState(chore?.dueDate ?? today);
  const [repeat, setRepeat] = useState<Repeat>(chore?.repeat ?? "none");
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  if (!me) return null;

  function submit(e: FormEvent) {
    e.preventDefault();
    try {
      actions.saveChore({
        ...(chore ? { id: chore.id } : {}),
        title,
        dueDate,
        repeat,
        assigneeId: assignee === "anyone" ? null : assignee,
      });
      toast.success(chore ? t("Saved") : t("Chore added"));
      onDone();
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  const quick = [
    { label: t("Today"), value: today },
    { label: t("Tomorrow"), value: addDaysISO(today, 1) },
    { label: t("In a week"), value: addDaysISO(today, 7) },
  ];
  const isQuick = quick.some((q) => q.value === dueDate);

  return (
    <form onSubmit={submit} className="space-y-6" noValidate>
      <Field id="chore-title" label={t("What needs doing?")}>
        <input
          id="chore-title"
          autoCapitalize="sentences"
          enterKeyHint="done"
          className={inputCls}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder={t("e.g. Clean the litter box")}
          autoComplete="off"
          autoFocus={!chore}
        />
      </Field>
      <Group label={t("Who does it?")}>
        <Segmented
          label={t("Who does it?")}
          value={assignee}
          onChange={setAssignee}
          options={[
            { value: me.email, label: t("Me") },
            ...(partner ? [{ value: partner.email, label: partner.name }] : []),
            { value: "anyone", label: t("Either of us") },
          ]}
        />
      </Group>
      <Group label={t("When?")}>
        <Segmented
          label={t("When?")}
          value={isQuick ? dueDate : "other"}
          onChange={(v) => v !== "other" && setDueDate(v)}
          options={[
            ...quick,
            ...(isQuick ? [] : [{ value: "other", label: friendlyDate(dueDate, today) }]),
          ]}
        />
        <label htmlFor="chore-due" className="sr-only">
          {t("Pick a day")}
        </label>
        <input
          id="chore-due"
          type="date"
          className={inputCls}
          value={dueDate}
          onChange={(e) => setDueDate(e.target.value)}
        />
      </Group>
      <Group label={t("How often?")}>
        <Segmented
          label={t("How often?")}
          value={repeat}
          onChange={setRepeat}
          options={REPEATS.map((r) => ({ value: r, label: t(REPEAT_LABEL[r]) }))}
        />
      </Group>
      {error && (
        <p role="alert" className={errorBox}>
          {error}
        </p>
      )}
      <div className={stickyFooter}>
        <button className={`${btnCls} w-full`}>{chore ? t("Save") : t("Add chore")}</button>
      </div>
      {chore && (
        <>
          <button
            type="button"
            onClick={() => setConfirmDelete(true)}
            className="min-h-12 w-full rounded-xl text-lg font-bold text-destructive hover:bg-destructive/10"
          >
            {t("Delete chore")}
          </button>
          <Confirm
            open={confirmDelete}
            onOpenChange={setConfirmDelete}
            title={t("Delete this chore?")}
            text={
              chore.repeat !== "none"
                ? t("“{title}” and its repeats will be removed.", { title: chore.title })
                : t("“{title}” will be removed.", { title: chore.title })
            }
            confirmLabel={t("Delete")}
            destructive
            onConfirm={() => {
              actions.deleteChore(chore.id);
              toast.success(t("Chore deleted"));
              onDone();
            }}
          />
        </>
      )}
    </form>
  );
}

// ---------------- Expenses ----------------

/**
 * Fast path: amount and category are all that's needed; who paid (me), shared (50/50) and
 * today are pre-filled. Note and day are one tap away.
 */
export function ExpenseForm({
  expense,
  defaultDate,
  onDone,
}: {
  expense: Expense | null;
  defaultDate?: string;
  onDone: () => void;
}) {
  const { me, expenses, settlements, userName } = useStore();
  const t = useT();
  const [amount, setAmount] = useState(expense ? (expense.amountBani / 100).toFixed(2) : "");
  const [description, setDescription] = useState(expense?.description ?? "");
  const [category, setCategory] = useState<Category>(expense?.category ?? "Groceries");
  const [paidBy, setPaidBy] = useState(expense?.paidBy ?? me?.email ?? "");
  const [split, setSplit] = useState<Split>(expense?.split ?? "shared");
  const [isPrivate, setPrivate] = useState(expense?.private ?? false);
  const [date, setDate] = useState(expense?.date ?? defaultDate ?? todayISO());
  const [more, setMore] = useState(!!expense);
  const [error, setError] = useState<string | null>(null);
  if (!me) return null;

  if (expense && expense.split === "personal" && expense.paidBy !== me.email) {
    return (
      <p className="text-lg">
        {t("This is {name}'s personal expense. Only they can change it.", {
          name: userName(expense.paidBy),
        })}
      </p>
    );
  }
  const alreadySettled =
    expense?.split === "shared" &&
    !unsettledForMonth(expenses, settlements, expense.date.slice(0, 7)).some(
      (e) => e.id === expense.id,
    );

  function submit(e: FormEvent) {
    e.preventDefault();
    const amountBani = parseLeiToBani(amount);
    if (amountBani === null) return setError(t("Type an amount, like 45 or 45,50."));
    if (!date) return setError(t("Pick a day."));
    const input = {
      amountBani,
      description: description.trim(),
      category,
      paidBy,
      date,
      split,
      private: isPrivate && paidBy === me!.email,
    };
    try {
      if (expense) actions.updateExpense(expense.id, input);
      else actions.addExpense(input);
      toast.success(expense ? t("Saved") : t("Added {amount}", { amount: formatLei(amountBani) }));
      onDone();
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  function remove() {
    if (!expense) return;
    actions.deleteExpense(expense.id);
    toast(t("Expense deleted"), {
      action: { label: t("Undo"), onClick: () => actions.restoreExpense(expense) },
    });
    onDone();
  }

  return (
    <form onSubmit={submit} className="space-y-6" noValidate>
      <div className="relative">
        <label htmlFor="exp-amount" className="sr-only">
          {t("How much?")}
        </label>
        <input
          id="exp-amount"
          enterKeyHint="done"
          inputMode="decimal"
          autoComplete="off"
          autoFocus={!expense}
          className="h-20 w-full rounded-2xl border-2 border-input bg-card px-5 pr-16 text-4xl font-extrabold tabular-nums placeholder:text-2xl placeholder:font-semibold placeholder:text-muted-foreground focus-visible:border-area focus-visible:outline-none"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          placeholder={t("Amount")}
        />
        <span className="pointer-events-none absolute inset-y-0 right-5 flex items-center text-xl font-bold text-muted-foreground">
          lei
        </span>
      </div>

      <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label={t("What kind?")}>
        {CATEGORIES.map((c) => {
          const Icon = CATEGORY_ICON[c];
          const active = c === category;
          return (
            <button
              key={c}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => setCategory(c)}
              className={cn(
                "flex min-h-18 flex-col items-center justify-center gap-1 rounded-2xl border-2 px-1 py-2 text-sm font-semibold",
                active
                  ? "border-area bg-area-soft text-area-ink"
                  : "border-border bg-card hover:border-input",
              )}
            >
              <Icon className="size-6" aria-hidden />
              {t(c)}
            </button>
          );
        })}
      </div>

      <MoneyFields
        paidBy={paidBy}
        setPaidBy={setPaidBy}
        split={split}
        setSplit={setSplit}
        isPrivate={isPrivate}
        setPrivate={setPrivate}
      />

      {more ? (
        <>
          <Field id="exp-desc" label={t("Note (optional)")}>
            <input
              id="exp-desc"
              className={inputCls}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={t("e.g. Kaufland weekly shop")}
              autoComplete="off"
            />
          </Field>
          <Field id="exp-date" label={t("Day")}>
            <input
              id="exp-date"
              type="date"
              className={inputCls}
              value={date}
              max={todayISO()}
              onChange={(e) => setDate(e.target.value)}
            />
          </Field>
        </>
      ) : (
        <button
          type="button"
          onClick={() => setMore(true)}
          className="min-h-12 font-semibold text-area-ink underline underline-offset-4"
        >
          {t("Add a note or change the day ({day})", { day: friendlyDate(date) })}
        </button>
      )}

      {alreadySettled && (
        <p className="rounded-xl bg-muted px-4 py-3 text-muted-foreground">
          {t("This one is already settled, so changing it won't change the balance.")}
        </p>
      )}
      {error && (
        <p role="alert" className={errorBox}>
          {error}
        </p>
      )}

      <div className={stickyFooter}>
        <button className={`${btnCls} w-full`}>
          <Check className="size-6" aria-hidden /> {expense ? t("Save") : t("Add expense")}
        </button>
      </div>
      {expense && (
        <button
          type="button"
          onClick={remove}
          className="min-h-12 w-full rounded-xl text-lg font-bold text-destructive hover:bg-destructive/10"
        >
          {t("Delete expense")}
        </button>
      )}
    </form>
  );
}
