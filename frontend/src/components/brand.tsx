import { cn } from "@/lib/cn";

export function Brand({
  className,
  tone = "dark",
  compact = false,
}: {
  className?: string;
  tone?: "dark" | "light";
  compact?: boolean;
}) {
  const isLight = tone === "light";
  return (
    <div className={cn("flex items-center gap-2.5", className)}>
      <div
        className={cn(
          "flex h-10 w-10 shrink-0 items-center justify-center rounded-xl font-display text-xl font-bold shadow-sm",
          isLight ? "bg-white text-brand-800" : "bg-brand-800 text-white",
        )}
        aria-hidden="true"
      >
        D
      </div>
      <div className="leading-tight">
        <p
          className={cn(
            "font-display text-xl font-semibold tracking-tight",
            isLight ? "text-white" : "text-stone-900",
          )}
        >
          Danna
        </p>
        {!compact && (
          <p
            className={cn(
              "text-[10px] font-semibold uppercase tracking-[0.2em]",
              isLight ? "text-brand-100" : "text-stone-500",
            )}
          >
            Cartera de crédito
          </p>
        )}
      </div>
    </div>
  );
}
