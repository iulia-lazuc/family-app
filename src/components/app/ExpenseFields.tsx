import type { ReactNode } from "react";
import { Lock, Users, User } from "lucide-react";
import { Segmented } from "./Controls";
import { useStore, type Split } from "@/lib/store";
import { useT } from "@/lib/i18n";

export function Group({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string | undefined;
  children: ReactNode;
}) {
  return (
    <div className="space-y-2">
      <p className="text-lg font-semibold">{label}</p>
      {children}
      {hint && <p className="text-muted-foreground">{hint}</p>}
    </div>
  );
}

/** Who paid, shared or personal, and (for personal) whether the partner can see it. */
export function MoneyFields({
  paidBy,
  setPaidBy,
  split,
  setSplit,
  isPrivate,
  setPrivate,
}: {
  paidBy: string;
  setPaidBy: (v: string) => void;
  split: Split;
  setSplit: (v: Split) => void;
  isPrivate: boolean;
  setPrivate: (v: boolean) => void;
}) {
  const { me, partner } = useStore();
  const t = useT();
  if (!me) return null;
  const mine = paidBy === me.email;
  return (
    <>
      {partner && (
        <Group label={t("Who paid?")}>
          <Segmented
            label={t("Who paid?")}
            value={paidBy}
            onChange={setPaidBy}
            options={[
              { value: me.email, label: t("Me") },
              { value: partner.email, label: partner.name },
            ]}
          />
        </Group>
      )}
      <Group
        label={t("Is it shared?")}
        hint={
          split === "shared"
            ? t("Split 50/50 and counted in the balance.")
            : t("Not split. Only for the person who paid.")
        }
      >
        <Segmented
          label={t("Is it shared?")}
          value={split}
          onChange={setSplit}
          options={[
            { value: "shared", label: t("Shared 50/50") },
            { value: "personal", label: t("Personal") },
          ]}
        />
      </Group>
      {split === "personal" && mine && partner && (
        <Group
          label={t("Who can see it?")}
          hint={
            isPrivate
              ? t("Hidden from {name} in the app. It's still a row in your shared sheet.", {
                  name: partner.name,
                })
              : undefined
          }
        >
          <Segmented
            label={t("Who can see it?")}
            value={isPrivate ? "private" : "visible"}
            onChange={(v) => setPrivate(v === "private")}
            options={[
              { value: "visible", label: t("{name} can see it", { name: partner.name }) },
              { value: "private", label: t("Only me") },
            ]}
          />
        </Group>
      )}
    </>
  );
}

/** Small label that says what kind of expense it is. */
export function SplitBadge({ split, isPrivate }: { split: Split; isPrivate: boolean }) {
  const t = useT();
  const Icon = split === "shared" ? Users : isPrivate ? Lock : User;
  const text = split === "shared" ? t("Shared") : isPrivate ? t("Only me") : t("Personal");
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-sm font-semibold text-muted-foreground">
      <Icon className="size-3.5" aria-hidden /> {text}
    </span>
  );
}
