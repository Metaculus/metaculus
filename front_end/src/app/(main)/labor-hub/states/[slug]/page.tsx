import { Metadata } from "next";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";

import { getPublicSettings } from "@/utils/public_settings.server";

import { HubCtaCard } from "../../jobs/components/hub_cta_card";
import { CompareProvider } from "../components/compare_context";
import { ComparePill } from "../components/compare_pill";
import { ForecastCard } from "../components/forecast_card";
import {
  OtherStates,
  StateCredits,
  StateMethodology,
} from "../components/state_footer";
import { StateHead } from "../components/state_head";
import { ALL_STATE_SLUGS, getStateBySlug } from "../data/states";
import { fetchStatePageData } from "../helpers/fetch_state_forecasts";

type Params = { slug: string };

export function generateStaticParams(): Params[] {
  return ALL_STATE_SLUGS.map((slug) => ({ slug }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<Params>;
}): Promise<Metadata> {
  const { slug } = await params;
  const state = getStateBySlug(slug);
  if (!state) return {};

  const t = await getTranslations();
  const { PUBLIC_APP_URL } = getPublicSettings();
  const title = t("laborHubStateTitle", { state: state.name });
  const description = t("laborHubStateDescription", { state: state.name });

  return {
    title,
    description,
    alternates: { canonical: `${PUBLIC_APP_URL}/labor-hub/states/${slug}/` },
    robots: { index: false, follow: false },
    openGraph: { title, description },
  };
}

export default async function StatePage({
  params,
}: {
  params: Promise<Params>;
}) {
  const { slug } = await params;
  const state = getStateBySlug(slug);
  if (!state) notFound();

  const [t, locale, data] = await Promise.all([
    getTranslations(),
    getLocale(),
    fetchStatePageData(state),
  ]);
  const updated =
    data.updatedAt != null
      ? new Intl.DateTimeFormat(locale, { dateStyle: "long" }).format(
          new Date(data.updatedAt * 1000)
        )
      : null;

  return (
    <CompareProvider>
      <main className="mx-auto flex w-full max-w-7xl flex-col gap-3 px-3 pb-16 pt-4 sm:gap-6 sm:px-8 md:pt-8 xl:px-16">
        <StateHead
          state={state}
          top={data.top}
          updated={updated}
          locale={locale}
        />

        {data.top.map((forecast) => (
          <ForecastCard
            key={forecast.key}
            id={forecast.key}
            forecast={forecast}
            state={state}
            locale={locale}
          />
        ))}

        {data.own.length > 0 && (
          <section className="flex flex-col gap-3 sm:gap-4">
            <h2 className="m-0 mt-2 px-1 text-xl font-bold tracking-tight text-blue-900 dark:text-blue-900-dark sm:text-[26px]">
              {t("laborHubStateQuestions", { state: state.name })}
            </h2>
            <div className="grid items-start gap-3 sm:gap-4 lg:grid-cols-2">
              {data.own.map((forecast) => (
                <ForecastCard
                  key={forecast.key}
                  id={forecast.key}
                  forecast={forecast}
                  state={state}
                  locale={locale}
                />
              ))}
            </div>
          </section>
        )}

        <StateMethodology />

        <ComparePill
          labels={{
            compareWith: t("laborHubStateCompareWith"),
            unitedStates: t("laborHubStateUnitedStates"),
            us: t("laborHubStateUs"),
            otherStates: t("laborHubStateOtherStates"),
          }}
        />

        <OtherStates current={state} />
        <HubCtaCard />
        <StateCredits />
      </main>
    </CompareProvider>
  );
}
