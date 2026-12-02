import { Check, Repeat as RepeatIcon } from "lucide-react";
import { toast } from "sonner";
import { Avatar } from "./Controls";
import { actions, errorMessage, useStore, type Chore } from "@/lib/store";
import { friendlyDate } from "@/lib/dates";
import { REPEAT_LABEL } from "@/lib/recurrence";
import { useT } from "@/lib/i18n";
import { cn } from "@/lib/utils";

/** A chore with a big round "done" button on the left; tapping the text opens it for editing. */
export function ChoreRow({
  chore,
  today,
  onEdit,
  compact,
}: {
  chore: Chore;
  today: string;
  onEdit?: (c: Chore) => void;
  compact?: boolean;
}) {
  const { me, userName } = useStore();
  const t = useT();
  const late = chore.dueDate < today;
  const anyone = chore.assigneeId === null;
  const mine = chore.assigneeId === me?.email;
  const who = anyone ? t("Either of us") : mine ? t("You") : userName(chore.assigneeId);

  function complete() {
    try {
      const { nextId, nextDue } = actions.completeChore(chore.id, today);
      toast.success(
        nextDue ? t("Done! Next time: {when}", { when: friendlyDate(nextDue, today) }) : t("Done!"),
        {
          action: { label: t("Undo"), onClick: () => actions.undoCompleteChore(chore.id, nextId) },
        },
      );
    } catch (e) {
      toast.error(errorMessage(e));
    }
  }

  const body = (
    <>
      <span className="block truncate text-xl font-semibold">{chore.title}</span>
      <span className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-muted-foreground">
        <span className={cn(late && "rounded-full bg-amber-100 px-2 font-semibold text-amber-900")}>
          {late
            ? t("Since {day}", { day: friendlyDate(chore.dueDate, today) })
            : friendlyDate(chore.dueDate, today)}
        </span>
        {chore.repeat !== "none" && (
          <span className="flex items-center gap-1">
            <RepeatIcon className="size-4" aria-hidden />
            {t(REPEAT_LABEL[chore.repeat])}
          </span>
        )}
        {!compact && (
          <span className="flex items-center gap-1.5">
            <Avatar
              name={anyone ? "?" : mine ? (me?.name ?? "?") : who}
              tone={anyone ? "muted" : "primary"}
            />
            {who}
          </span>
        )}
      </span>
    </>
  );

  return (
    <li className="grid grid-cols-[auto_minmax(0,1fr)] items-center rounded-2xl bg-card shadow-card">
      <button
        type="button"
        onClick={complete}
        aria-label={t("Mark “{title}” as done", { title: chore.title })}
        className="group flex size-16 items-center justify-center rounded-l-2xl focus-visible:outline-2 focus-visible:outline-ring"
      >
        <span className="flex size-9 items-center justify-center rounded-full border-[2.5px] border-input group-hover:border-area group-hover:bg-area-soft group-active:bg-area">
          <Check className="size-5 text-area-ink opacity-0 group-hover:opacity-100" aria-hidden />
        </span>
      </button>
      {onEdit ? (
        <button
          type="button"
          onClick={() => onEdit(chore)}
          className="min-w-0 py-3 pr-4 text-left focus-visible:outline-2 focus-visible:outline-ring"
        >
          {body}
        </button>
      ) : (
        <div className="min-w-0 py-3 pr-4">{body}</div>
      )}
    </li>
  );
}
