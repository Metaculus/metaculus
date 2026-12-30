import { getTranslations } from "next-intl/server";

import ServerProjectsApi from "@/services/api/projects/projects.server";

import { CASE_STUDIES } from "./components/case_studies/constants";
import ServicesPageTemplate from "./components/templates/services_page_template";
import { sortServiceTournaments } from "./helpers";
import ServiceConfig from "./serviceConfig";

export const metadata = {
  title: "Partner with Metaculus",
  description:
    "Discover how your organization can collaborate with Metaculus to improve strategic decision-making through forecasting. Explore our solutions for quantifying risk, identifying top talent, and enabling internal forecasting.",
};

export default async function ServicesPage() {
  const t = await getTranslations();
  const { mainPageTournamentsList } = ServiceConfig;

  const tournaments = await ServerProjectsApi.getTournaments({
    show_on_services_page: true,
  });

  const mainPageTournaments = tournaments.filter((tournament) =>
    mainPageTournamentsList.find(
      ({ id }) => String(id) === tournament.slug || id === tournament.id
    )
  );

  const sortedTournaments = sortServiceTournaments(mainPageTournaments);

  return (
    <ServicesPageTemplate
      heading={{
        overview: t("weHelpOrganizationsMakeBetterDecisions"),
      }}
      solutions={{
        title: t("solutions"),
        description: t("learnAboutPotentialWays"),
      }}
      tournaments={{
        title: t("launchTournament"),
        description: t("launchTournamentDescription"),
        data: sortedTournaments,
      }}
      privateInstances={{
        title: t("privateInstances"),
        description: t("deployMetaculusPlatform"),
      }}
      proForecasters={{
        title: t("proForecasters"),
        firstPart: t("engageProForecasters"),
        secondPart: t("ourMostAccurateForecasters"),
      }}
      workshop={{
        title: t("hostWorkshop"),
        description: t("hostWorkshopDescription"),
        href: "/services/workshops",
      }}
      caseStudies={{
        title: t("caseStudiesTitle"),
        description: t("caseStudiesDescription"),
        cards: CASE_STUDIES,
      }}
    />
  );
}
