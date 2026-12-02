import type { ReactNode } from "react";
import { Drawer, DrawerContent, DrawerDescription, DrawerTitle } from "@/components/ui/drawer";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { cn } from "@/lib/utils";
import { LANGS, setLang, useLang, useT } from "@/lib/i18n";

/** Pill-shaped single choice. The selected pill takes the current area's color. */
export function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
  className,
}: {
  label: string;
  value: T;
  options: { value: T; label: string; icon?: ReactNode }[];
  onChange: (v: T) => void;
  className?: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className={cn("flex flex-wrap gap-2", className)}>
      {options.map((o) => {
        const active = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(o.value)}
            className={cn(
              "inline-flex min-h-12 items-center gap-2 rounded-full border-2 px-4 text-base font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
              active
                ? "border-area bg-area text-white"
                : "border-border bg-card text-foreground hover:border-input",
            )}
          >
            {o.icon}
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

/** Bottom sheet for add/edit forms. */
export function BottomSheet({
  open,
  onOpenChange,
  title,
  description,
  children,
  className,
  hideTitle,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  title: string;
  /** Title only for screen readers (when the content already says what it is). */
  hideTitle?: boolean;
  description?: string | undefined;
  children: ReactNode;
  className?: string | undefined;
}) {
  return (
    <Drawer
      open={open}
      onOpenChange={onOpenChange}
      shouldScaleBackground={false}
      repositionInputs={false}
    >
      <DrawerContent
        className={cn(
          "sheet-above-keyboard mx-auto max-h-[94dvh] max-w-lg rounded-t-[28px] border-0 bg-background",
          className,
        )}
      >
        <div className="overflow-y-auto overscroll-contain px-5 pt-3 pb-[calc(1rem+env(safe-area-inset-bottom))]">
          <DrawerTitle className={hideTitle ? "sr-only" : "text-2xl font-extrabold"}>
            {title}
          </DrawerTitle>
          {description ? (
            <DrawerDescription className="mt-1 text-base">{description}</DrawerDescription>
          ) : (
            <DrawerDescription className="sr-only">{title}</DrawerDescription>
          )}
          <div className={hideTitle ? "mt-2" : "mt-5"}>{children}</div>
        </div>
      </DrawerContent>
    </Drawer>
  );
}

/** Confirmation for actions that are hard to take back. */
export function Confirm({
  open,
  onOpenChange,
  title,
  text,
  confirmLabel,
  onConfirm,
  destructive,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  title: string;
  text: string;
  confirmLabel: string;
  onConfirm: () => void;
  destructive?: boolean;
}) {
  const t = useT();
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent className="rounded-3xl">
        <AlertDialogHeader>
          <AlertDialogTitle className="text-xl font-extrabold">{title}</AlertDialogTitle>
          <AlertDialogDescription className="text-base">{text}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter className="gap-2">
          <AlertDialogCancel className="h-12 rounded-xl text-base font-bold">
            {t("Cancel")}
          </AlertDialogCancel>
          <AlertDialogAction
            onClick={onConfirm}
            className={cn(
              "h-12 rounded-xl text-base font-bold",
              destructive && "bg-destructive text-destructive-foreground hover:bg-destructive/90",
            )}
          >
            {confirmLabel}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

/** Small round initial, used to show who a chore or expense belongs to. */
export function Avatar({ name, tone = "primary" }: { name: string; tone?: "primary" | "muted" }) {
  return (
    <span
      aria-hidden
      className={cn(
        "inline-flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-extrabold",
        tone === "primary" ? "bg-area-soft text-area-ink" : "bg-muted text-muted-foreground",
      )}
    >
      {name.trim().charAt(0).toUpperCase() || "?"}
    </span>
  );
}

/** Language switch shown on the sign-in screen and in Settings. */
export function LanguagePicker() {
  const lang = useLang();
  const t = useT();
  return <Segmented label={t("Language")} value={lang} onChange={setLang} options={LANGS} />;
}
