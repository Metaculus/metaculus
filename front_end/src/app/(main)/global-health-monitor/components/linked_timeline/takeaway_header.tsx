"use client";

import { useTranslations } from "next-intl";
import { ReactNode } from "react";

import { DISEASE_NAME_KEYS, DiseaseId } from "../../config/diseases";
import { GhmValueKey } from "../../config/questions";
import { ChangeChip } from "../change_chip";
import { useGhmSnapshot } from "../ghm_data_provider";
import { ResolvedChip } from "../resolved_chip";

export type TakeawayView = {
  id: string;
  diseases: DiseaseId[];
  lead: GhmValueKey;
  content: ReactNode;
};

export function TakeawayHeader({ takeaway }: { takeaway: TakeawayView }) {
  const t = useTranslations();
  const snapshot = useGhmSnapshot();
  const lead = snapshot?.textValues[takeaway.lead];

  return (
    <div className="mb-1 flex flex-wrap items-center gap-2">
      {takeaway.diseases.map((disease) => (
        <span
          key={disease}
          className="text-xs font-bold uppercase tracking-wide text-blue-700 dark:text-blue-700-dark"
        >
          {t(DISEASE_NAME_KEYS[disease])}
        </span>
      ))}
      {lead?.resolution ? (
        <ResolvedChip resolution={lead.resolution} />
      ) : (
        lead?.change &&
        snapshot?.compareEdition && (
          <ChangeChip
            change={lead.change}
            sinceLabel={snapshot.compareEdition.label}
          />
        )
      )}
    </div>
  );
}

export function TakeawayText({ children }: { children: ReactNode }) {
  return (
    <div className="text-sm leading-normal text-blue-900 [text-wrap:pretty] dark:text-blue-900-dark">
      {children}
    </div>
  );
}
