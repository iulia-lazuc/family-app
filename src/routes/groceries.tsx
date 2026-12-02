import { createFileRoute } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { Check, Receipt, ShoppingBasket, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { AppShell, EmptyState, SectionTitle, errorMessage } from "@/components/app/AppShell";
import { Field, btnCls, btnGhostCls, inputCls } from "@/components/app/AuthCard";
import { BottomSheet } from "@/components/app/Controls";
import { GroceryAddForm, GrocerySuggestions } from "@/components/app/forms";
import { MoneyFields } from "@/components/app/ExpenseFields";
import { actions, useStore, type Grocery, type Split } from "@/lib/store";
import { formatLei, parseLeiToBani } from "@/lib/money";
import { useT } from "@/lib/i18n";

export const Route = createFileRoute("/groceries")({
  head: () => ({
    meta: [
      { title: "Groceries · Together" },
      { name: "description", content: "Your shared shopping list." },
      { property: "og:title", content: "Groceries · Together" },
      { property: "og:description", content: "Your shared shopping list." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: GroceriesPage,
});

function GroceriesPage() {
  const t = useT();
  return (
    <AppShell area="groceries" title={t("Groceries")}>
      <Groceries />
    </AppShell>
  );
}

function Groceries() {
  const { groceries } = useStore();
  const t = useT();
  const [finishing, setFinishing] = useState(false);
  const open = groceries.filter((g) => !g.done).sort((a, b) => b.createdAt - a.createdAt);
  const done = groceries.filter((g) => g.done);

  return (
    <>
      <GroceryAddForm withSuggestions={false} />

      {groceries.length === 0 ? (
        <div className="mt-6">
          <EmptyState
            icon={<ShoppingBasket className="size-8" aria-hidden />}
            title={t("The list is empty")}
            text={t("Add what you need. You'll both see it.")}
          />
        </div>
      ) : (
        <>
          <SectionTitle count={open.length}>{t("To buy")}</SectionTitle>
          {open.length === 0 ? (
            <p className="rounded-2xl bg-area-soft px-5 py-4 text-lg font-semibold text-area-ink">
              {t("Everything is in the basket.")}
            </p>
          ) : (
            <ul className="space-y-2">
              {open.map((g) => (
                <Row key={g.id} item={g} />
              ))}
            </ul>
          )}
          {done.length > 0 && (
            <>
              <SectionTitle count={done.length}>{t("In the basket")}</SectionTitle>
              <ul className="space-y-2">
                {done.map((g) => (
                  <Row key={g.id} item={g} />
                ))}
              </ul>
            </>
          )}
        </>
      )}

      <div className="mt-8">
        <GrocerySuggestions />
      </div>

      {done.length > 0 && (
        <div className="hide-when-typing fixed inset-x-0 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-10 mx-auto max-w-lg px-5 pb-3">
          <button
            type="button"
            className={`${btnCls} w-full shadow-lg`}
            onClick={() => setFinishing(true)}
          >
            <Receipt className="size-6" aria-hidden /> {t("Done shopping")}
          </button>
        </div>
      )}

      <BottomSheet
        open={finishing}
        onOpenChange={setFinishing}
        title={t("Done shopping")}
        description={t("Type the total from the receipt.")}
        className="area-groceries"
      >
        {finishing && <FinishShopping count={done.length} onDone={() => setFinishing(false)} />}
      </BottomSheet>
    </>
  );
}

function Row({ item }: { item: Grocery }) {
  const t = useT();
  return (
    <li className="grid grid-cols-[minmax(0,1fr)_auto] items-center rounded-2xl bg-card shadow-card">
      <button
        type="button"
        role="checkbox"
        aria-checked={item.done}
        onClick={() => actions.toggleGrocery(item.id)}
        className="flex min-h-16 min-w-0 items-center gap-4 px-4 py-3 text-left"
      >
        <span
          className={`flex size-9 shrink-0 items-center justify-center rounded-full border-[2.5px] ${item.done ? "border-area bg-area text-white" : "border-input"}`}
        >
          {item.done && <Check className="size-5" aria-hidden />}
        </span>
        <span
          className={`min-w-0 truncate text-xl ${item.done ? "text-muted-foreground line-through" : "font-semibold"}`}
        >
          {item.name}
        </span>
        {item.quantity && (
          <span className="shrink-0 rounded-full bg-muted px-3 py-0.5 font-semibold text-muted-foreground">
            {item.quantity}
          </span>
        )}
      </button>
      <button
        type="button"
        aria-label={t("Remove {name}", { name: item.name })}
        onClick={() => {
          actions.deleteGrocery(item.id);
          toast(t("Removed {name}", { name: item.name }), {
            action: { label: t("Undo"), onClick: () => actions.restoreGrocery(item) },
          });
        }}
        className="mr-1 inline-flex size-12 items-center justify-center rounded-full text-muted-foreground hover:bg-muted"
      >
        <Trash2 className="size-5" aria-hidden />
      </button>
    </li>
  );
}

function FinishShopping({ count, onDone }: { count: number; onDone: () => void }) {
  const { me } = useStore();
  const t = useT();
  const [amount, setAmount] = useState("");
  const [paidBy, setPaidBy] = useState(me?.email ?? "");
  const [split, setSplit] = useState<Split>("shared");
  const [isPrivate, setPrivate] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function save(e: FormEvent) {
    e.preventDefault();
    const amountBani = parseLeiToBani(amount);
    if (amountBani === null) return setError(t("Type the total, like 145 or 145,50."));
    try {
      actions.finishShopping({ amountBani, paidBy, split, private: isPrivate });
      toast.success(t("Saved {amount} in Money", { amount: formatLei(amountBani) }));
      onDone();
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  return (
    <form onSubmit={save} className="space-y-6" noValidate>
      <Field id="receipt" label={t("Receipt total")}>
        <div className="relative">
          <input
            id="receipt"
            enterKeyHint="done"
            inputMode="decimal"
            autoComplete="off"
            autoFocus
            className={`${inputCls} h-16 pr-14 text-3xl font-extrabold`}
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            placeholder={t("Amount")}
          />
          <span className="pointer-events-none absolute inset-y-0 right-4 flex items-center text-lg font-bold text-muted-foreground">
            lei
          </span>
        </div>
      </Field>
      <MoneyFields
        paidBy={paidBy}
        setPaidBy={setPaidBy}
        split={split}
        setSplit={setSplit}
        isPrivate={isPrivate}
        setPrivate={setPrivate}
      />
      {error && (
        <p
          role="alert"
          className="rounded-xl bg-destructive/10 px-4 py-3 text-lg font-semibold text-destructive"
        >
          {error}
        </p>
      )}
      <button className={`${btnCls} w-full`}>{t("Save and clear {n} items", { n: count })}</button>
      <button
        type="button"
        className={`${btnGhostCls} w-full`}
        onClick={() => {
          actions.clearDoneGroceries();
          toast(t("List cleared"));
          onDone();
        }}
      >
        {t("No receipt, just clear the list")}
      </button>
    </form>
  );
}
