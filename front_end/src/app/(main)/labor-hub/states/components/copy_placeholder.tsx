import cn from "@/utils/core/cn";

/** Marks a place for copy that hasn't been written yet. */
export function CopyPlaceholder({
  children,
  className,
}: {
  children: string;
  className?: string;
}) {
  return (
    <p
      className={cn(
        "m-0 rounded border border-dashed border-blue-500 px-2.5 py-2 text-[13px] italic leading-snug text-blue-600 dark:border-blue-500-dark dark:text-blue-600-dark",
        className
      )}
    >
      {children}
    </p>
  );
}
