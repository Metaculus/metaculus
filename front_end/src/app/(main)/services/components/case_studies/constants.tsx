import Link from "next/link";

import { TCaseStudyCard } from "./types";
import CoefficientGivingLogoDark from "../../assets/coefficient-giving-light.svg?url";
import CoefficientGivingLogoLight from "../../assets/coefficient-giving.svg?url";
import FrontiersDiseasePreventionPreview from "../../assets/frontiers-disease-prevention-preview.png";
import OwidLogoDark from "../../assets/owid-light.svg?url";
import OwidPreview from "../../assets/owid-report-preview.png";
import OwidLogoLight from "../../assets/owid.svg?url";

export const CASE_STUDIES: TCaseStudyCard[] = [
  {
    id: "frontiers-disease-prevention",
    title: "Frontiers in Disease Prevention",
    body: {
      intro: "Among the key findings:",
      bullets: [
        "Pros were more cautious than Coefficient Giving's team on the M72 tuberculosis vaccine. They leaned on historical base rates and flagged supply chain barriers, which strengthened the case for funding several TB vaccine candidates at once.",
        "Pros expect microneedle patch vaccines to win first approval as early as June 2032, sooner than the team assumed. That pushed CG to take short-term investments in the technology more seriously.",
        "Pros backed the team's instinct on gene drive mosquitoes: formal bans are likely to come after the first open-environment release, which Pros put around April 2036.",
      ],
    },
    partners: {
      logos: [
        {
          alt: "Coefficient Giving",
          lightSrc: CoefficientGivingLogoLight,
          darkSrc: CoefficientGivingLogoDark,
        },
      ],
    },
    aboutInitiative: (
      <>
        Coefficient Giving&apos;s Global Health R&D team asked 15{" "}
        <Link href="/services/pro-forecasters/" className="underline">
          Metaculus Pro Forecasters
        </Link>{" "}
        to forecast 10 questions about four frontier disease-prevention
        technologies: the M72 and MTBVAC tuberculosis vaccines, microneedle
        patch vaccines, and gene drive mosquitoes for malaria. The Pros worked
        only from public information and had no access to CG&apos;s internal
        data. That gave CG an independent benchmark for checking its own
        milestone estimates. For each question, the Pros delivered a probability
        distribution, written reasoning and a ranked list of the factors that
        most affect each timeline. CG is now using the forecasts to size and
        defend multi-million dollar grant decisions.
      </>
    ),
    report: {
      previewImageSrc: FrontiersDiseasePreventionPreview,
      previewImageAlt: "Frontiers in Disease Prevention case study preview",
      fileName: "frontiers-disease-prevention",
      pageCount: 23,
      publishedAtLabel: "2026",
    },
    cta: {
      labelKey: "readFullReport",
      href: "https://www.metaculus.com/files/Frontiers-Disease-Prevention-Report-2026",
    },
  },
  {
    id: "owid-next-100-years",
    title: "Forecasting Our World in Data: The Next 100 Years",
    body: {
      intro: "Among the key findings:",
      bullets: [
        "The next 100 years were expected to see high-growth, longer lifespans, and radically higher productivity, largely driven by AI and associated technological developments.",
        "Energy was predicted to become cleaner and more abundant overall in the long run.",
        "Long-run demographics and political shifts were a key uncertainty, with declining fertility, stabilizing population with AI-disaster tail risks, flat trust in government, and a slowly climbing number of people living in liberal democracies.",
      ],
    },
    partners: {
      logos: [
        {
          alt: "Our World in Data",
          lightSrc: OwidLogoLight,
          darkSrc: OwidLogoDark,
          sizePx: 28,
        },
      ],
    },
    aboutInitiative:
      "Developed in collaboration with Our World in Data (OWID), this project deployed Metaculus Pro Forecasters to predict key measures of human progress over various time horizons. Thirty OWID-tracked time-series metrics were selected to collectively illuminate what the future might hold according to Metaculus's most accurate forecasters.",
    report: {
      previewImageSrc: OwidPreview,
      previewImageAlt: "OWID report preview",
      fileName: "owid-report",
      pageCount: 65,
      publishedAtLabel: "Feb 20, 2025",
    },
    cta: {
      labelKey: "readFullReport",
      href: "https://www.metaculus.com/files/OWID%2Breport",
    },
  },
];
