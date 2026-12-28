"use client";

import React, { createContext, useContext, useMemo, useState } from "react";

import useSearchParams from "@/hooks/use_search_params";
import { TournamentPreview, TournamentsSortBy } from "@/types/projects";

import {
  TOURNAMENTS_SEARCH,
  TOURNAMENTS_SORT,
} from "../constants/query_params";
import {
  getDefaultSortForSection,
  selectTournamentsForSection,
} from "../helpers";
import { filterTournaments } from "../helpers/tournament_filters";
import { useTournamentFilters } from "../hooks/use_tournament_filters";
import { TournamentsSection } from "../types";

type TournamentsSectionCtxValue = {
  current: TournamentsSection;
  items: TournamentPreview[];
  count: number;
  nowTs: number;
  defaultSort: TournamentsSortBy;
  isSearching: boolean;
  infoOpen: boolean;
  toggleInfo: () => void;
  closeInfo: () => void;
};

const TournamentsSectionCtx = createContext<TournamentsSectionCtxValue | null>(
  null
);

export function TournamentsSectionProvider(props: {
  tournaments: TournamentPreview[];
  current: TournamentsSection;
  children: React.ReactNode;
  nowTs: number;
}) {
  const { tournaments, current, children, nowTs } = props;
  const [infoOpen, setInfoOpen] = useState(true);
  const { params } = useSearchParams();

  const searchQuery = (params.get(TOURNAMENTS_SEARCH) ?? "").trim();
  const isSearching = searchQuery.length > 0;

  const defaultSort = getDefaultSortForSection(current);

  const sectionItems = useMemo(
    () => selectTournamentsForSection(tournaments, current),
    [tournaments, current]
  );

  const filterOpts = useMemo(() => ({ defaultSort }), [defaultSort]);
  const { filtered } = useTournamentFilters(sectionItems, filterOpts);

  const searchSort = params.get(TOURNAMENTS_SORT) as TournamentsSortBy | null;

  const crossTabFiltered = useMemo(
    () =>
      isSearching
        ? filterTournaments(tournaments, searchQuery, searchSort)
        : [],
    [tournaments, searchQuery, isSearching, searchSort]
  );

  const items = isSearching ? crossTabFiltered : filtered;

  const value = useMemo<TournamentsSectionCtxValue>(
    () => ({
      current,
      items,
      count: items.length,
      isSearching,
      infoOpen,
      nowTs,
      defaultSort,
      toggleInfo: () => setInfoOpen((v) => !v),
      closeInfo: () => setInfoOpen(false),
    }),
    [current, items, isSearching, infoOpen, nowTs, defaultSort]
  );

  return (
    <TournamentsSectionCtx.Provider value={value}>
      {children}
    </TournamentsSectionCtx.Provider>
  );
}

export function useTournamentsSection() {
  const ctx = useContext(TournamentsSectionCtx);
  if (!ctx) {
    throw new Error(
      "useTournamentsSection must be used within TournamentsSectionProvider"
    );
  }
  return ctx;
}
