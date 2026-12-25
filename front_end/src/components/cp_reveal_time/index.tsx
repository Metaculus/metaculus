"use client";
import dynamic from "next/dynamic";

import { keepPageOnMissingChunk } from "@/components/outdated_page_notice";

const CpRevealTime = dynamic(
  () => import("./cp_reveal_time").catch(keepPageOnMissingChunk),
  { ssr: false }
);

export default CpRevealTime;
