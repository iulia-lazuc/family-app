import type { ReactNode } from "react";
import { LanguagePicker } from "./Controls";

export function AuthCard({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: string;
  children: ReactNode;
}) {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col px-5 py-8">
      <div className="mb-10 flex items-center gap-3">
        <img src="/favicon.svg" alt="" className="size-12" />
        <span className="text-2xl font-extrabold tracking-tight">Together</span>
      </div>
      <h1 className="text-3xl font-extrabold tracking-tight">{title}</h1>
      {subtitle && <p className="mt-3 text-lg text-muted-foreground">{subtitle}</p>}
      <div className="mt-8">{children}</div>
      <div className="mt-auto pt-12">
        <LanguagePicker />
      </div>
    </main>
  );
}

export function Field({
  id,
  label,
  children,
  hint,
}: {
  id: string;
  label: string;
  children: ReactNode;
  hint?: string;
}) {
  return (
    <div className="space-y-2">
      <label htmlFor={id} className="block text-lg font-semibold">
        {label}
      </label>
      {children}
      {hint && <p className="text-muted-foreground">{hint}</p>}
    </div>
  );
}

export const inputCls =
  "h-14 w-full rounded-xl border-2 border-input bg-card px-4 text-lg placeholder:text-muted-foreground focus-visible:border-area focus-visible:outline-none";
export const btnCls =
  "inline-flex min-h-14 items-center justify-center gap-2 rounded-2xl bg-area px-5 text-lg font-bold text-white hover:opacity-90 disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";
export const btnGhostCls =
  "inline-flex min-h-14 items-center justify-center gap-2 rounded-2xl border-2 bg-card px-5 text-lg font-bold text-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring";
