import { defineSources, Edition } from "./types";
import {
  DataPoint,
  DiseaseLink,
  Forecast,
  Term,
  Trend,
} from "../components/tokens";

const FLUVIEW_WEEK_48 =
  "https://www.cdc.gov/fluview/surveillance/2026-week-48.html";

const SRC = defineSources({
  cdcFluPositivity: {
    source: "cdcFluView",
    label: "Clinical lab specimens positive for influenza (week ending Dec 5)",
    value: "16.1%",
    asOf: "2026-12-05",
    url: FLUVIEW_WEEK_48,
  },
  cdcFluH1n1: {
    source: "cdcFluView",
    label: "Subtyped influenza A specimens that are H1N1 (week ending Dec 5)",
    value: "99.7%",
    asOf: "2026-12-05",
    url: FLUVIEW_WEEK_48,
  },
  cdcFluAdmissions: {
    source: "cdcFluView",
    label: "Influenza hospital admissions (week ending Dec 5)",
    value: "22,607",
    asOf: "2026-12-05",
    url: FLUVIEW_WEEK_48,
  },
  cdcFluAdmissionsRate: {
    source: "cdcFluView",
    label:
      "Weekly flu hospital admissions per 100,000, NHSN (week ending Dec 5)",
    value: "6.7",
    asOf: "2026-12-05",
    url: FLUVIEW_WEEK_48,
  },
  cdcMeaslesUs2026: {
    source: "cdcMeasles",
    label: "Confirmed US measles cases in 2026",
    value: "7,828",
    asOf: "2026-12-10",
  },
  cdcMeaslesDeaths: {
    source: "cdcMeasles",
    label: "US measles deaths in 2026",
    value: "17",
    asOf: "2026-12-11",
  },
  ecdcMeasles12Months: {
    source: "ecdcMeasles",
    label: "EU/EEA measles cases over the 12 months to October 2026",
    value: "2,441",
    asOf: "2026-10-31",
  },
  cdcEbolaCases: {
    source: "cdcEbola",
    label: "Confirmed Bundibugyo Ebola cases in the outbreak, all countries",
    value: "13,309",
    asOf: "2026-12-13",
  },
  cdcEbolaDeaths: {
    source: "cdcEbola",
    label: "Confirmed Bundibugyo Ebola deaths in the outbreak, all countries",
    value: "6,639",
    asOf: "2026-12-13",
  },
  usdaScrewworm2026: {
    source: "usdaScrewworm",
    label: "Confirmed US New World screwworm animal cases in 2026",
    value: "226",
    asOf: "2026-12-08",
  },
  spfChikFrance: {
    source: "spfChikungunya",
    label: "Locally acquired chikungunya cases in mainland France in 2026",
    value: "218",
    asOf: "2026-11-30",
    url: "https://www.santepubliquefrance.fr/maladies-a-transmission-vectorielle/chikungunya/bulletin-national/chikungunya-dengue-zika-et-32",
  },
});

const DRC_TIP =
  "Democratic Republic of the Congo. The outbreak began in Ituri Province.";
const JULY_2027_TIP =
  "The question counts cases first confirmed in the US before July 1, 2027.";

export const EDITION_2026_12: Edition = {
  slug: "2026-12",
  asOf: "2026-12-16T12:00:00Z",
  // Section order and cards, as published.
  layout: [
    {
      id: "respiratory",
      cards: [
        { postId: 44971 },
        { postId: 45086, value: "respPeakWeek" },
        { postId: 44967, value: "fluSeverityTop" },
        { postId: 44977, value: "fluH1n1Share" },
        { postId: 46502 },
        { postId: 46509 },
        { postId: 46546, value: "fluVaccineEffectiveness" },
        { postId: 46545 },
      ],
    },
    {
      id: "measles",
      cards: [
        { postId: 44970 },
        { postId: 42089, value: "measlesUs2026" },
        { postId: 42477, value: "measlesUsHospitalization2026" },
        { postId: 42517, value: "measlesUsElimination" },
      ],
    },
    {
      id: "ebola",
      cards: [
        { postId: 45008, value: "ebolaUsCaseBeforeJul2027" },
        { postId: 43726 },
      ],
    },
    {
      id: "screwworm",
      cards: [
        { postId: 44965, value: "screwwormUs2027" },
        { postId: 43869, value: "screwwormUs2026" },
      ],
    },
    { id: "chikungunya", cards: [{ postId: 45018, value: "chikEea2026" }] },
    {
      id: "h5",
      layout: "column",
      cards: [{ postId: 45011, value: "h5Pheic" }],
    },
    {
      id: "plague",
      layout: "column",
      cards: [{ postId: 45987, value: "plagueRussiaFatalities" }],
    },
  ],
  takeaways: [
    {
      id: "measles",
      diseases: ["measles"],
      lead: "measlesUs2026",
      content: (
        <>
          US cases reached <DataPoint s={SRC.cdcMeaslesUs2026}>7,828</DataPoint>{" "}
          by December 10, and the weekly count keeps growing (885 new cases in
          the latest week). Forecasters now expect{" "}
          <Forecast v="measlesUs2026" suffix=" cases by year end" change /> and{" "}
          <Forecast v="measlesUs2027" suffix=" in 2027" change />. CDC now
          counts 17 <DiseaseLink d="measles">measles</DiseaseLink> deaths this
          year.
        </>
      ),
    },
    {
      id: "screwworm",
      diseases: ["screwworm"],
      lead: "screwwormUs2027",
      content: (
        <>
          November was the outbreak’s worst month by far, with more than 100
          confirmed cases, about triple October. The US reached{" "}
          <DataPoint s={SRC.usdaScrewworm2026}>226 cases</DataPoint> by December
          8, and forecasters{" "}
          <Trend
            v="screwwormUs2027"
            up="nearly doubled their 2027 estimate to"
            down="lowered their 2027 estimate to"
            steady="held their 2027 estimate at"
          />{" "}
          <Forecast v="screwwormUs2027" suffix=" US animal cases" change />.
        </>
      ),
    },
    {
      id: "respiratory",
      diseases: ["respiratory"],
      lead: "fluH1n1Share",
      content: (
        <>
          <DiseaseLink d="respiratory">Flu</DiseaseLink> kept climbing into
          December, and it’s still almost all H1N1. Forecasters put H1N1 at{" "}
          <Forecast v="fluH1n1Share" suffix=" of influenza A" change /> and{" "}
          <Trend
            v="respPeakCovid"
            up="raised the COVID-19 peak to"
            down="lowered the COVID-19 peak to"
            steady="kept the COVID-19 peak at"
          />{" "}
          <Forecast v="respPeakCovid" suffix=" per 100,000" change />. They
          expect combined hospitalizations to peak around{" "}
          <Forecast v="respPeakWeek" />.
        </>
      ),
    },
    {
      id: "ebola",
      diseases: ["ebola"],
      lead: "ebolaUsCaseBeforeJul2027",
      content: (
        <>
          The outbreak passed{" "}
          <DataPoint s={SRC.cdcEbolaCases}>13,300 confirmed cases</DataPoint>{" "}
          and is still adding about 470 a week. Forecasters{" "}
          <Trend
            v="ebolaUsCaseBeforeJul2027"
            up="raised"
            down="cut"
            steady="held"
          />{" "}
          the chance of a first US case before{" "}
          <Term tip={JULY_2027_TIP}>July 2027</Term>{" "}
          <Trend v="ebolaUsCaseBeforeJul2027" up="to" down="to" steady="at" />{" "}
          <Forecast v="ebolaUsCaseBeforeJul2027" /> as the months pass with
          none. Nigeria was declared Ebola-free on December 7.
        </>
      ),
    },
    {
      id: "chikungunya",
      diseases: ["chikungunya"],
      lead: "chikEea2026",
      content: (
        <>
          France’s transmission season is over, ending at{" "}
          <DataPoint s={SRC.spfChikFrance}>
            218 locally acquired cases
          </DataPoint>
          . Forecasters now expect{" "}
          <Forecast v="chikEea2026" suffix=" cases" change /> for the EU/EEA in
          2026.
        </>
      ),
    },
  ],
  sections: {
    respiratory: {
      body: (
        <>
          <p>
            Forecasters expect peak weekly hospital admissions per 100,000 of{" "}
            <Forecast v="respPeakInfluenza" /> for influenza,{" "}
            <Forecast v="respPeakCovid" /> for COVID-19 (up from 2.3 in
            November) and <Forecast v="respPeakRsvInfants" /> for RSV in
            children under 5, with a combined peak of{" "}
            <Forecast v="respPeakCombined" /> around{" "}
            <Forecast v="respPeakWeek" interval />. That’s 3 days later than in
            November.
          </p>
          <p>
            Using CDC’s hospital reporting network (NHSN), forecasters expect
            flu admissions to peak at{" "}
            <Forecast v="fluNhsnPeakUs" suffix=" per 100,000" interval />{" "}
            nationally around <Forecast v="fluNhsnPeakWeekUs" />, and at{" "}
            <Forecast v="fluNhsnPeakVirginia" /> in Virginia around{" "}
            <Forecast v="fluNhsnPeakWeekVirginia" />.
          </p>
          <p>
            Flu is still rising, but slowly. In the week ending December 5,{" "}
            <DataPoint s={SRC.cdcFluPositivity}>16.1%</DataPoint> of clinical
            lab specimens tested positive for influenza, and hospitals reported{" "}
            <DataPoint s={SRC.cdcFluAdmissions}>22,607</DataPoint> flu
            admissions, or{" "}
            <DataPoint s={SRC.cdcFluAdmissionsRate}>6.7</DataPoint> per 100,000.
            Fifteen children have died of flu so far this season. H1N1 made up{" "}
            <DataPoint s={SRC.cdcFluH1n1}>99.7%</DataPoint> of subtyped
            influenza A that week. Forecasters now put H1N1 at{" "}
            <Forecast v="fluH1n1Share" interval /> of the season, up from 87.8%
            in November. The forecast for the CDC season severity rating is{" "}
            <Forecast v="fluSeverityModerate" /> Moderate,{" "}
            <Forecast v="fluSeverityHigh" /> High,{" "}
            <Forecast v="fluSeverityLow" /> Low or lower and{" "}
            <Forecast v="fluSeverityVeryHigh" /> Very High or higher. CDC’s
            in-season assessment still rates the season low overall, and
            moderate for adults 65 and older.
          </p>
          <p>
            Forecasters expect this season’s flu vaccine to be{" "}
            <Forecast
              v="fluVaccineEffectiveness"
              suffix=" effective"
              interval
            />
            , close to the historical median of about 42%. They expect vaccine
            coverage of <Forecast v="fluVaccineCoverageChildren" /> for children
            and <Forecast v="fluVaccineCoverageAdults" /> for adults.
          </p>
        </>
      ),
      proSummary: (
        <p>
          Flu has grown in a near straight line instead of taking off, so Pros
          backed away from an early December peak and now center on the last 2
          weeks of December. One Pro reads the slow national rise as a sign that
          regions will peak at different times, which would mean a flatter,
          lower national peak. The steady growth also moved Pros further toward
          a Moderate season. COVID-19 is running about twice last season’s
          level, so Pros raised that peak and expect it around New Year. On the
          vaccine, small studies from New Zealand and South America pulled some
          Pros below average, since much of the circulating H1N1 carries a
          mutation that partly escapes vaccine antibodies.
        </p>
      ),
      sources: [SRC.cdcFluPositivity, SRC.cdcFluH1n1, SRC.cdcFluAdmissionsRate],
    },
    measles: {
      body: (
        <>
          <p>
            US cases reached{" "}
            <DataPoint s={SRC.cdcMeaslesUs2026}>7,828</DataPoint> as of December
            10, more than 3 times all of 2025 and the most since 1991. The pace
            keeps picking up: CDC added 885 cases in the latest week and 904 in
            the 9 days before that, and Wisconsin now has a statewide epidemic.
            On December 11, CDC raised its count of measles deaths this year to{" "}
            <DataPoint s={SRC.cdcMeaslesDeaths}>17</DataPoint>. Forecasters
            expect <Forecast v="measlesUs2026" change interval /> US cases by
            the end of 2026, with about{" "}
            <Forecast v="measlesUsHospitalization2026" /> hospitalized.
          </p>
          <p>
            For 2027, forecasters expect{" "}
            <Forecast v="measlesUs2027" change interval /> US cases and{" "}
            <Forecast v="measlesEea2027" change interval /> in Europe. EU/EEA
            countries reported just 70 cases in October, mostly in Italy and
            Bulgaria, and{" "}
            <DataPoint s={SRC.ecdcMeasles12Months}>2,441</DataPoint> over the 12
            months to October.
          </p>
        </>
      ),
      proSummary: (
        <p>
          Pros underestimated the late-year surge and have raised their
          forecasts several times since November. One forecaster who tracks
          state health department sites counts about 8,900 cases, with
          exponential growth mostly outside the Amish communities where
          Wisconsin’s outbreak started. Holiday gatherings drove a spike last
          January, and Pros expect the same this time, so 2027 now looks more
          like 2026 than like earlier years. For Europe, they’ve widened the
          upper end in case a large outbreak hits a community with low
          vaccination.
        </p>
      ),
      sources: [SRC.cdcMeaslesUs2026, SRC.ecdcMeasles12Months],
    },
    ebola: {
      body: (
        <>
          <p>
            As of December 13, CDC counts{" "}
            <DataPoint s={SRC.cdcEbolaCases}>13,309 confirmed cases</DataPoint>{" "}
            and <DataPoint s={SRC.cdcEbolaDeaths}>6,639 deaths</DataPoint>{" "}
            across all affected countries, up from 11,145 and 5,437 in
            mid-November. Almost all are in the <Term tip={DRC_TIP}>DRC</Term>,
            which has added about 460 to 520 confirmed cases a week since
            mid-November. Nigeria was declared Ebola-free on December 7, and
            Kenya’s 9 cases have all been discharged, with every monitored
            contact out of quarantine.
          </p>
          <p>
            Forecasters{" "}
            <Trend
              v="ebolaUsCaseBeforeJul2027"
              up="raised"
              down="lowered"
              steady="held"
            />{" "}
            the chance of a{" "}
            <Forecast v="ebolaUsCaseBeforeJul2027">first US case</Forecast>{" "}
            before July 2027{" "}
            <Trend v="ebolaUsCaseBeforeJul2027" up="to" down="to" steady="at" />{" "}
            <Forecast v="ebolaUsCaseBeforeJul2027" />, down from 11.6%. CDC
            still reports no US cases and calls the chance of spread to the US
            very low. Forecasters still expect{" "}
            <Forecast v="ebolaCasesOutbreakEnd" /> confirmed cases by the time
            the outbreak ends.
          </p>
        </>
      ),
      proSummary: (
        <p>
          Pros have trimmed their forecasts as the weeks pass without a US case.
          US entry rules are still strict: anyone who’s been in the DRC in the
          past 21 days can’t board a commercial flight to the US. One Pro notes
          that while the chance is low, so is the bar, since a single confirmed
          case would resolve the question.
        </p>
      ),
      sources: [SRC.cdcEbolaCases, SRC.cdcEbolaDeaths],
    },
    screwworm: {
      body: (
        <>
          <p>
            November was the outbreak’s worst month by far. USDA confirmed more
            than 100 cases, about triple October’s count, and kept confirming 4
            or 5 a day into December. As of December 8, the US had{" "}
            <DataPoint s={SRC.usdaScrewworm2026}>
              226 confirmed animal cases
            </DataPoint>{" "}
            in 2026 across Texas, New Mexico and Arizona, including 26 dogs and
            2 cats. Texas logged a record 37 cases in the week ending December
            4.
          </p>
          <p>
            Forecasters now expect{" "}
            <Forecast v="screwwormUs2027" suffix=" animal cases" interval /> in
            2027, up from 244 in November, and <Forecast v="screwwormUs2026" />{" "}
            for all of 2026, up from 179. On December 2, the US and Mexico set
            up a permanent joint eradication program, and the Nogales, Arizona
            port has reopened to Mexican cattle.
          </p>
        </>
      ),
      proSummary: (
        <p>
          Pros expected cooler weather to slow things in November. It didn’t.
          Cases have climbed in a near straight line for weeks, so Pros now
          treat overwintering into 2027 as close to certain. They don’t see
          enough sterile flies to get ahead of the outbreak until the new
          production facility opens in 2027 and ramps up, and spread in dogs and
          wildlife makes control harder. Their ranges for 2027 are now wide,
          from a few hundred cases to more than 1,000.
        </p>
      ),
      sources: [SRC.usdaScrewworm2026],
    },
    chikungunya: {
      body: (
        <p>
          Local transmission in France has ended for the year. When enhanced
          surveillance closed on November 30, mainland France had{" "}
          <DataPoint s={SRC.spfChikFrance}>
            218 locally acquired cases
          </DataPoint>{" "}
          across 31 clusters, with only 4 new cases in the last 3 weeks. Italy
          has reported 1. Forecasters now expect{" "}
          <Forecast v="chikEea2026" suffix=" locally acquired cases" interval />{" "}
          in the EU/EEA for 2026, down from 250 in November.
        </p>
      ),
      proSummary: (
        <p>
          The cold finally caught up with the mosquitoes. Pros expect no more
          locally acquired cases this year and have pulled their forecasts in to
          match the current count.
        </p>
      ),
      sources: [SRC.spfChikFrance],
    },
  },
};
