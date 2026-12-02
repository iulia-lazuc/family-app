import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { Check, Sparkles } from "lucide-react";
import { AppShell, EmptyState, SectionTitle } from "@/components/app/AppShell";
import { Avatar, BottomSheet, Segmented } from "@/components/app/Controls";
import { ChoreRow } from "@/components/app/ChoreRow";
import { ChoreForm } from "@/components/app/forms";
import { useStore, type Chore } from "@/lib/store";
import { choreGroup, formatDay, todayISO, type ChoreGroup } from "@/lib/dates";
import { useT } from "@/lib/i18n";

export const Route = createFileRoute("/chores")({
  head: () => ({
    meta: [
      { title: "Chores · Together" },
      { name: "description", content: "Who does what around the house, and when." },
      { property: "og:title", content: "Chores · Together" },
      { property: "og:description", content: "Who does what around the house, and when." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: ChoresPage,
});

function ChoresPage() {
  const t = useT();
  const [editing, setEditing] = useState<Chore | null>(null);
  return (
    <AppShell area="chores" title={t("Chores")}>
      <ChoreList onEdit={setEditing} />
      <BottomSheet
        open={editing !== null}
        onOpenChange={(o) => {
          if (!o) setEditing(null);
        }}
        title={t("Change chore")}
        className="area-chores"
      >
        {editing && <ChoreForm key={editing.id} chore={editing} onDone={() => setEditing(null)} />}
      </BottomSheet>
    </AppShell>
  );
}

const GROUPS: ChoreGroup[] = ["Overdue", "Today", "This week", "Later"];
// Calm wording on purpose: late chores are "still open", not "overdue".
const GROUP_LABEL: Record<ChoreGroup, string> = {
  Overdue: "Still open",
  Today: "Today",
  "This week": "This week",
  Later: "Later",
};

function ChoreList({ onEdit }: { onEdit: (c: Chore) => void }) {
  const { me, partner, chores, userName } = useStore();
  const t = useT();
  const [who, setWho] = useState<string>("all");
  const today = todayISO();
  if (!me) return null;

  if (chores.length === 0) {
    return (
      <EmptyState
        icon={<Sparkles className="size-8" aria-hidden />}
        title={t("No chores yet")}
        text={t("Tap + to add the jobs around the house and decide who does what.")}
      />
    );
  }

  const shown = (c: Chore) => who === "all" || c.assigneeId === who || c.assigneeId === null;
  const open = chores
    .filter((c) => !c.doneAt && shown(c))
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate) || a.title.localeCompare(b.title));
  const weekAgo = Date.now() - 7 * 864e5;
  const recent = chores
    .filter((c) => c.doneAt && c.doneAt > weekAgo)
    .sort((a, b) => b.doneAt! - a.doneAt!);
  const count = (id: string) => recent.filter((c) => c.doneBy === id).length;

  return (
    <>
      {partner && (
        <Segmented
          label={t("Show chores for")}
          value={who}
          onChange={setWho}
          options={[
            { value: "all", label: t("Both of us") },
            { value: me.email, label: t("Me") },
            { value: partner.email, label: partner.name },
          ]}
        />
      )}

      {open.length === 0 ? (
        <p className="mt-6 flex items-center gap-2 rounded-2xl bg-area-soft px-5 py-4 text-lg font-semibold text-area-ink">
          <Check className="size-5" aria-hidden />
          {who === "all"
            ? t("Nothing to do. Enjoy it!")
            : who === me.email
              ? t("Nothing on your list. Enjoy it!")
              : t("Nothing on {name}'s list.", { name: userName(who) })}
        </p>
      ) : (
        GROUPS.map((g) => {
          const items = open.filter((c) => choreGroup(c.dueDate, today) === g);
          if (items.length === 0) return null;
          return (
            <section key={g} aria-label={t(GROUP_LABEL[g])}>
              <SectionTitle count={items.length}>{t(GROUP_LABEL[g])}</SectionTitle>
              <ul className="space-y-2">
                {items.map((c) => (
                  <ChoreRow key={c.id} chore={c} today={today} onEdit={onEdit} />
                ))}
              </ul>
            </section>
          );
        })
      )}

      {recent.length > 0 && (
        <>
          <SectionTitle>{t("Done this week")}</SectionTitle>
          {partner && (
            <p className="mb-3 flex items-center gap-5 text-lg font-semibold">
              <span className="flex items-center gap-2">
                <Avatar name={me.name} /> {t("You")} {count(me.email)}
              </span>
              <span className="flex items-center gap-2">
                <Avatar name={partner.name} /> {partner.name} {count(partner.email)}
              </span>
            </p>
          )}
          <ul className="space-y-1">
            {recent.slice(0, 12).map((c) => (
              <li key={c.id} className="flex items-center gap-3 px-1 py-2 text-muted-foreground">
                <Check className="size-5 shrink-0 text-area" aria-hidden />
                <span className="min-w-0 flex-1 truncate text-lg line-through">{c.title}</span>
                <span className="shrink-0">
                  {c.doneBy === me.email ? t("You") : userName(c.doneBy)},{" "}
                  {formatDay(c.doneAt!, "EEE")}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}
