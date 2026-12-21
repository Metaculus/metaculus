import { faArrowRight } from "@fortawesome/free-solid-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import Link from "next/link";
import { getTranslations } from "next-intl/server";

import cn from "@/utils/core/cn";

/** `quiet` sits in the page's own colours instead of standing out against them. */
export async function HubCtaCard({ quiet = false }: { quiet?: boolean }) {
  const t = await getTranslations();
  return (
    <Link
      href="/labor-hub/"
      className={cn(
        "group flex items-center justify-between gap-4 rounded-md px-6 py-5 no-underline transition-colors sm:px-9 sm:py-6",
        quiet
          ? "bg-gray-0 text-blue-700 hover:bg-blue-100 dark:bg-gray-0-dark dark:text-blue-700-dark dark:hover:bg-blue-100-dark"
          : "bg-blue-900 text-blue-200 hover:bg-blue-800 dark:bg-blue-900-dark dark:text-blue-200-dark dark:hover:bg-blue-800-dark"
      )}
    >
      <span className="flex flex-col">
        <strong
          className={cn(
            "text-base font-bold leading-tight sm:text-lg",
            quiet
              ? "text-blue-900 dark:text-blue-900-dark"
              : "text-gray-0 dark:text-gray-0-dark"
          )}
        >
          {t("laborHubJobsExploreCta")}
        </strong>
        <span
          className={cn(
            "mt-1 text-[13px]",
            quiet
              ? "text-blue-700 dark:text-blue-700-dark"
              : "text-blue-200 dark:text-blue-200-dark"
          )}
        >
          {t("laborHubJobsExploreCtaSub")}
        </span>
      </span>
      <span
        aria-hidden="true"
        className={cn(
          "flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[18px] font-semibold transition-[transform,background-color] duration-150 group-hover:translate-x-1",
          quiet
            ? "bg-blue-200 text-blue-800 group-hover:bg-blue-300 dark:bg-blue-200-dark dark:text-blue-800-dark dark:group-hover:bg-blue-300-dark"
            : "bg-gray-0 text-blue-900 group-hover:bg-blue-100 dark:bg-gray-0-dark dark:text-blue-900-dark dark:group-hover:bg-blue-100-dark"
        )}
      >
        <FontAwesomeIcon icon={faArrowRight} />
      </span>
    </Link>
  );
}
