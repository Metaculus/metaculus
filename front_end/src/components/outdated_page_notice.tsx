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
        "relative flex max-w-sm flex-col gap-2 rounded border border-gray-300 bg-gray-0 p-5 text-left text-sm text-blue-900 shadow-xl transition-opacity duration-200 dark:border-gray-300-dark dark:bg-gray-0-dark dark:text-blue-900-dark",
        item.visible ? "opacity-100" : "opacity-0"
      )}
    >
      <button
        onClick={() => toast.dismiss(item.id)}
        aria-label={t("close")}
        className="absolute right-0 top-0 px-3 py-2 text-xl text-blue-800 opacity-50 hover:text-blue-900 active:text-blue-700 dark:text-blue-800-dark dark:hover:text-blue-900-dark dark:active:text-blue-700-dark"
      >
        <FontAwesomeIcon icon={faXmark} />
      </button>
      <span className="pr-5 font-medium">{t("outdatedPageTitle")}</span>
      <span>{t("outdatedPageMessage")}</span>
      <div className="flex justify-end">
        <Button onClick={() => window.location.reload()}>{t("refresh")}</Button>
      </div>
    </div>
  );
};

export function showOutdatedPageNotice() {
  toast.custom((item) => <OutdatedPageNotice item={item} />, {
    id: TOAST_ID,
    duration: Infinity,
  });
}

const MissingComponent: FC<{
  onClose?: () => void;
  onCloseModal?: (isOpen: boolean) => void;
  markdown?: string;
}> = ({ onClose, onCloseModal, markdown }) => {
  useEffect(() => {
    showOutdatedPageNotice();
    // Lets a modal be opened again, so the notice comes back after dismissing it
    onClose?.();
    onCloseModal?.(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Forms around a missing editor can still submit its text, such as a restored
  // draft, so it has to stay visible
  return markdown ? (
    <div className="whitespace-pre-wrap break-words">{markdown}</div>
  ) : null;
};

/**
 * Use with every lazy-loaded client component (enforced by a lint rule):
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
