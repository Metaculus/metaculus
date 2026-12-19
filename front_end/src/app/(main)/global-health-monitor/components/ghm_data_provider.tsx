"use client";

import { createContext, ReactNode, useContext } from "react";

import { GhmValueKey } from "../config/questions";
import { GhmSnapshot, TokenDatum } from "../helpers/snapshot";

const GhmDataContext = createContext<GhmSnapshot | null>(null);

export function GhmDataProvider({
  snapshot,
  children,
}: {
  snapshot: GhmSnapshot;
  children: ReactNode;
}) {
  return (
    <GhmDataContext.Provider value={snapshot}>
      {children}
    </GhmDataContext.Provider>
  );
}

export function useGhmSnapshot(): GhmSnapshot | null {
  return useContext(GhmDataContext);
}

// As of publication, for the edition's text.
export function useGhmTextValue(key: GhmValueKey): TokenDatum | null {
  return useContext(GhmDataContext)?.textValues[key] ?? null;
}
