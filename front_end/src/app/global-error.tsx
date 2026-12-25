"use client";

import NextError from "next/error";
import { useEffect } from "react";

import { logError } from "@/utils/core/errors";
import { shouldReloadForMissingChunk } from "@/utils/core/missing_chunk";

export default function GlobalError({
  error,
}: {
  error: Error & { digest?: string };
}) {
  useEffect(() => {
    if (shouldReloadForMissingChunk(error)) {
      window.location.reload();
      return;
    }
    logError(error);
  }, [error]);

  return (
    <html>
      <body>
        <NextError statusCode={0} />
      </body>
    </html>
  );
}
