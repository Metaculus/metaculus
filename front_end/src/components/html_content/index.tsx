"use client";
import dynamic from "next/dynamic";

import { keepPageOnMissingChunk } from "@/components/outdated_page_notice";

const HtmlContent = dynamic(
  () => import("./html_content").catch(keepPageOnMissingChunk),
  { ssr: false }
);

export default HtmlContent;
