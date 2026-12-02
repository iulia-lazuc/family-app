import { Home, ShoppingBasket, Sparkles, Wallet, type LucideIcon } from "lucide-react";

export type Area = "home" | "groceries" | "chores" | "money";

/** Each area has one color and one icon, used everywhere it appears. */
export const AREAS: Record<
  Area,
  { label: string; icon: LucideIcon; cls: string; to: "/" | "/groceries" | "/chores" | "/expenses" }
> = {
  home: { label: "Home", icon: Home, cls: "", to: "/" },
  groceries: { label: "Groceries", icon: ShoppingBasket, cls: "area-groceries", to: "/groceries" },
  chores: { label: "Chores", icon: Sparkles, cls: "area-chores", to: "/chores" },
  money: { label: "Money", icon: Wallet, cls: "area-money", to: "/expenses" },
};

export function AreaIcon({ area, size = "md" }: { area: Area; size?: "sm" | "md" }) {
  const Icon = AREAS[area].icon;
  return (
    <span
      aria-hidden
      className={`${AREAS[area].cls} inline-flex shrink-0 items-center justify-center bg-area-soft text-area-ink ${size === "sm" ? "size-9 rounded-xl" : "size-11 rounded-2xl"}`}
    >
      <Icon className={size === "sm" ? "size-5" : "size-6"} />
    </span>
  );
}
