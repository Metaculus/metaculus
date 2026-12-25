"use client";

import { Turnstile } from "@marsidev/react-turnstile";
import { useTranslations } from "next-intl";
import { FC, useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

import Button from "@/components/ui/button";
import { usePublicSettings } from "@/contexts/public_settings_context";
import cn from "@/utils/core/cn";
import { withServerActionChallenge } from "@/utils/server_action_fetch";

// Server actions run one at a time, so a widget that never loads (e.g. blocked
// by an extension) or that the user ignores must not hold up the queue.
const LOAD_TIMEOUT = 15_000;
const INTERACTION_TIMEOUT = 60_000;

type Challenge = {
  promise: Promise<boolean>;
  resolve: (isSolved: boolean) => void;
};

/**
 * Lets the user pass a Cloudflare challenge that blocked a server action.
 * The Turnstile widget needs pre-clearance enabled, so that solving it sets
 * the cf_clearance cookie for the retried request.
 */
const ServerActionChallenge: FC = () => {
  const t = useTranslations();
  const { PUBLIC_TURNSTILE_SITE_KEY } = usePublicSettings();
  const challengeRef = useRef<Challenge | null>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const [isChallenged, setIsChallenged] = useState(false);
  const [isInteractive, setIsInteractive] = useState(false);

  const settle = useCallback((isSolved: boolean) => {
    challengeRef.current?.resolve(isSolved);
    challengeRef.current = null;
    setIsChallenged(false);
    setIsInteractive(false);
  }, []);

  useEffect(() => {
    if (!isChallenged) return;

    const timeout = setTimeout(
      () => settle(false),
      isInteractive ? INTERACTION_TIMEOUT : LOAD_TIMEOUT
    );
    return () => clearTimeout(timeout);
  }, [isChallenged, isInteractive, settle]);

  // An open dialog keeps Tab inside itself, so keyboard users can only reach
  // the card if focus is moved there.
  useEffect(() => {
    const dialog = document.querySelector<HTMLElement>('[aria-modal="true"]');
    if (!isInteractive || !dialog) return;

    cardRef.current?.focus();
    return () => {
      if (!dialog.contains(document.activeElement)) dialog.focus();
    };
  }, [isInteractive]);

  useEffect(() => {
    const solveChallenge = async () => {
      if (!PUBLIC_TURNSTILE_SITE_KEY) return false;

      if (!challengeRef.current) {
        let resolve: Challenge["resolve"] = () => {};
        const promise = new Promise<boolean>((res) => {
          resolve = res;
        });
        challengeRef.current = { promise, resolve };
        setIsChallenged(true);
      }

      return challengeRef.current.promise;
    };

    const baseFetch = window.fetch;
    const wrappedFetch = withServerActionChallenge(
      baseFetch.bind(window),
      solveChallenge
    );
    window.fetch = wrappedFetch as typeof fetch;

    return () => {
      // Leave it alone if something else has wrapped fetch since
      if (window.fetch === wrappedFetch) {
        window.fetch = baseFetch;
      }
      settle(false);
    };
  }, [PUBLIC_TURNSTILE_SITE_KEY, settle]);

  if (!isChallenged) return null;

  // Rendered straight into <body>: open dialogs make the rest of the page inert
  return createPortal(
    <div
      ref={cardRef}
      tabIndex={-1}
      className={cn(
        "fixed bottom-4 left-1/2 z-popover -translate-x-1/2 outline-none",
        isInteractive &&
          "flex flex-col items-center gap-3 rounded bg-gray-0 p-5 text-sm text-blue-900 shadow-xl dark:bg-gray-0-dark dark:text-blue-900-dark"
      )}
    >
      {isInteractive && (
        <p role="alert" className="m-0">
          {t("confirmHumanToContinue")}
        </p>
      )}
      <Turnstile
        siteKey={PUBLIC_TURNSTILE_SITE_KEY}
        options={{ appearance: "interaction-only", retry: "never" }}
        scriptOptions={{ onError: () => settle(false) }}
        onBeforeInteractive={() => setIsInteractive(true)}
        onSuccess={() => settle(true)}
        onError={() => settle(false)}
        onUnsupported={() => settle(false)}
      />
      {isInteractive && (
        <Button variant="link" size="sm" onClick={() => settle(false)}>
          {t("dismiss")}
        </Button>
      )}
    </div>,
    document.body
  );
};

export default ServerActionChallenge;
