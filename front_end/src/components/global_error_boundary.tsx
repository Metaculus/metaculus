"use client";
import { FC, useEffect } from "react";

import Button from "@/components/ui/button";
import { API_ERROR_TAG, extractError, logError } from "@/utils/core/errors";
import { shouldReloadForMissingChunk } from "@/utils/core/missing_chunk";

type GlobalErrorProps = {
  error: unknown;
  reset?: () => void;
};

export const GlobalErrorContainer: FC<GlobalErrorProps> = ({
  error,
  reset,
}) => {
  return (
    <div className="flex h-screen w-full flex-col items-center justify-center">
      <h2 className="whitespace-break-spaces">
        {extractError(error) || "Error"}
      </h2>
      {reset && (
        <Button variant="primary" onClick={reset}>
          Try again
        </Button>
      )}
    </div>
  );
};

type GlobalErrorBoundaryProps = {
  error: Error & { digest?: string };
  reset: () => void;
};

const GlobalErrorBoundary: FC<GlobalErrorBoundaryProps> = ({
  error,
  reset,
}) => {
  console.log("\n\n--- ERROR ---\n\n");
  console.log("Error message:", error);
  console.log("Error name:", error.stack);

  useEffect(() => {
    if (shouldReloadForMissingChunk(error)) {
      window.location.reload();
      return;
    }
    logError(error);
  }, [error]);

  // error.digest ensures we use display actual message on production build
  // for more info see definition of ApiError class
  return (
    <GlobalErrorContainer
      error={error?.digest?.replace(`${API_ERROR_TAG} `, "") ?? error}
      reset={reset}
    />
  );
};

export default GlobalErrorBoundary;
