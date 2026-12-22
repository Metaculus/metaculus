"use client";

import { faXmark } from "@fortawesome/free-solid-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { useTranslations } from "next-intl";
import { FC, useEffect } from "react";
import toast, { Toast } from "react-hot-toast";

import Button from "@/components/ui/button";
import cn from "@/utils/core/cn";
import { isMissingChunkError } from "@/utils/core/missing_chunk";

const TOAST_ID = "outdated-page";

// Next.js sets this when a tab calls a server action that the current version
// doesn't have
const ACTION_NOT_FOUND_HEADER = "x-nextjs-action-not-found";

const OutdatedPageNotice: FC<{ item: Toast }> = ({ item }) => {
  const t = useTranslations();

  return (
    <div
      role="alert"
      className={cn(
        "flex max-w-md items-start gap-3 rounded-md bg-gray-0 px-4 py-3 text-sm leading-snug text-gray-900 shadow-lg transition-opacity duration-200 dark:bg-blue-700-dark dark:text-gray-0-dark",
        item.visible ? "opacity-100" : "opacity-0"
      )}
    >
      <div className="flex flex-1 flex-col items-start gap-2">
        <span className="font-medium">{t("outdatedPageTitle")}</span>
        <span>{t("outdatedPageMessage")}</span>
        <Button variant="primary" onClick={() => window.location.reload()}>
          {t("refresh")}
        </Button>
      </div>
      <button
        onClick={() => toast.dismiss(item.id)}
        aria-label={t("close")}
        className="-mr-1 flex size-5 flex-none items-center justify-center rounded border-none bg-transparent text-gray-600 dark:text-gray-0-dark"
      >
        <FontAwesomeIcon icon={faXmark} />
      </button>
    </div>
  );
};

export function showOutdatedPageNotice() {
  toast.custom((item) => <OutdatedPageNotice item={item} />, {
    id: TOAST_ID,
    duration: Infinity,
  });
}

const MissingComponent: FC<{ onClose?: () => void }> = ({ onClose }) => {
  useEffect(() => {
    showOutdatedPageNotice();
    // Lets a modal be opened again, so the notice comes back after dismissing it
    onClose?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return null;
};

/**
 * Use with every lazy-loaded client component:
 * `dynamic(() => import("./modal").catch(keepPageOnMissingChunk))`
 *
 * A tab opened before a deploy can request a chunk that no longer exists. Without
 * this, that replaces the whole page with the error page and loses unsaved input.
 */
export function keepPageOnMissingChunk(error: unknown): never {
  if (!isMissingChunkError(error)) throw error;

  // `never` keeps the props type of the component that failed to load
  return { default: MissingComponent } as never;
}

/**
 * Shows the notice when a server action no longer exists. Listens to responses,
 * because callers handle action errors in many different ways.
 */
export const OutdatedPageListener: FC = () => {
  useEffect(() => {
    const originalFetch = window.fetch;
    const fetchWithCheck = (async (...args: Parameters<typeof fetch>) => {
      const response = await originalFetch(...args);
      if (response.headers.get(ACTION_NOT_FOUND_HEADER) === "1") {
        showOutdatedPageNotice();
      }
      return response;
    }) as typeof window.fetch;
    window.fetch = fetchWithCheck;

    return () => {
      if (window.fetch === fetchWithCheck) window.fetch = originalFetch;
    };
  }, []);

  return null;
};
