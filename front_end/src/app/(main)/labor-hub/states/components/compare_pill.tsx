"use client";

import { faCheck } from "@fortawesome/free-solid-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { type ReactNode } from "react";

import cn from "@/utils/core/cn";

import { useCompare } from "./compare_context";

type Props = {
  labels: {
    compareWith: string;
    unitedStates: string;
    us: string;
    otherStates: string;
  };
};

/** The page's only comparison control, floating at the bottom centre. */
export function ComparePill({ labels }: Props) {
  const { us, otherStates, setUs, setOtherStates } = useCompare();

  return (
    <div className="sticky bottom-3 z-20 flex justify-center sm:bottom-4 print:hidden">
      <fieldset className="m-0 flex items-center gap-0.5 rounded-full border border-blue-400 bg-gray-0 py-1 pl-3 pr-1.5 shadow-[0_10px_30px_-10px_rgba(0,0,0,0.45)] dark:border-blue-400-dark dark:bg-gray-0-dark sm:gap-1 sm:py-1.5 sm:pl-[18px] sm:pr-2">
        <legend className="float-left mr-0.5 text-[11px] font-semibold uppercase tracking-wide text-blue-700 dark:text-blue-700-dark sm:mr-1.5 sm:text-xs">
          {labels.compareWith}
        </legend>
        <CompareCheckbox
          checked={us}
          onChange={setUs}
          label={
            <>
              <span className="sm:hidden">{labels.us}</span>
              <span className="hidden sm:inline">{labels.unitedStates}</span>
            </>
          }
        />
        <CompareCheckbox
          checked={otherStates}
          onChange={setOtherStates}
          label={labels.otherStates}
        />
      </fieldset>
    </div>
  );
}

function CompareCheckbox({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (value: boolean) => void;
  label: ReactNode;
}) {
  return (
    <label className="flex cursor-pointer items-center gap-2 whitespace-nowrap rounded-full px-2 py-1.5 text-sm font-medium text-blue-800 transition-colors hover:bg-blue-200 has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-blue-600 dark:text-blue-800-dark dark:hover:bg-blue-200-dark sm:px-2.5 sm:text-[15px]">
      <input
        type="checkbox"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        className="peer sr-only"
      />
      <span
        aria-hidden="true"
        className={cn(
          "grid size-[18px] shrink-0 place-items-center rounded border-[1.5px] text-[11px] transition-colors",
          checked
            ? "border-blue-900 bg-blue-900 text-gray-0 dark:border-blue-900-dark dark:bg-blue-900-dark dark:text-gray-0-dark"
            : "border-blue-600 bg-gray-0 text-transparent dark:border-blue-600-dark dark:bg-gray-0-dark"
        )}
      >
        <FontAwesomeIcon icon={faCheck} />
      </span>
      {label}
    </label>
  );
}
