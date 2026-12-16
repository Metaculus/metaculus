"use client";

import {
  createContext,
  type ReactNode,
  useContext,
  useMemo,
  useState,
} from "react";

export type CompareState = { us: boolean; otherStates: boolean };

type CompareContextValue = CompareState & {
  setUs: (value: boolean) => void;
  setOtherStates: (value: boolean) => void;
};

const CompareContext = createContext<CompareContextValue | null>(null);

/** The page-wide Compare setting: both off on load, not kept anywhere. */
export function CompareProvider({ children }: { children: ReactNode }) {
  const [us, setUs] = useState(false);
  const [otherStates, setOtherStates] = useState(false);
  const value = useMemo(
    () => ({ us, otherStates, setUs, setOtherStates }),
    [us, otherStates]
  );
  return (
    <CompareContext.Provider value={value}>{children}</CompareContext.Provider>
  );
}

export function useCompare(): CompareContextValue {
  const value = useContext(CompareContext);
  if (!value) throw new Error("useCompare must be used inside CompareProvider");
  return value;
}
