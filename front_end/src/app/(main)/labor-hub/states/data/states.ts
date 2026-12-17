/**
 * AI Workforce Futures state pages: which forecasts each state shows, plus the
 * copy Christian supplies per forecast. Copy here is English only, like the
 * Global Health Monitor editions; UI strings live in messages/. Public history,
 * 2025 levels and projections live in history.ts, keyed by region and forecast key.
 */

export type ForecastUnit = "percentChange" | "percent" | "weeks";

/** What a level line counts ("About 64,200 jobs in May 2030"). */
export type LevelUnit = "jobs" | "hires" | "weeks" | "students";

/** When in the year the source measures the level. */
export type LevelTiming = "may" | "fall";

export type StateForecastConfig = {
  key: string;
  postId: number;
  /** Sub-question label for a group post (one sub-question per region). */
  regionLabel?: string;
  title: string;
  /** The card heading, with the period ("…, % change May 2025→May 2030"). */
  heading: string;
  /** The summary tile label. */
  shortTitle: string;
  /** A one-line definition under the heading, when a term needs one. */
  definition?: string;
  unit: ForecastUnit;
  targetYear: number;
  levelUnit?: LevelUnit;
  levelTiming?: LevelTiming;
  /** Short source note for the chart ("BLS OEWS, May of each year"). */
  source: string;
  /** What's behind the forecast (Christian). */
  behind?: string;
  /** What decisions it could inform (Christian). */
  informs?: string;
};

type SharedForecast = Omit<StateForecastConfig, "regionLabel">;

type ForecastEditorial = Pick<StateForecastConfig, "behind" | "informs">;

export const US_REGION_LABEL = "United States";

const SHARED_FORECASTS: SharedForecast[] = [
  {
    key: "young-worker-hires",
    postId: 46732,
    title: "Stable new hires of workers aged 22 to 34",
    heading: "Stable new hires of workers aged 22 to 34, % change 2025→2027",
    shortTitle: "Young-worker new hires",
    source: "Census QWI, yearly totals",
    unit: "percentChange",
    targetYear: 2027,
    levelUnit: "hires",
  },
  {
    key: "nonfarm-employment",
    postId: 46714,
    title: "Total nonfarm employment",
    heading: "Total nonfarm employment, % change 2025→2030",
    shortTitle: "Nonfarm employment",
    source: "BLS CES, annual averages",
    unit: "percentChange",
    targetYear: 2030,
    levelUnit: "jobs",
  },
  {
    key: "office-admin-employment",
    postId: 46674,
    title: "Office and administrative support employment",
    heading:
      "Office and administrative support employment, % change May 2025→May 2030",
    shortTitle: "Office and admin jobs",
    source: "BLS OEWS, May of each year, from 2019 when the job codes changed",
    unit: "percentChange",
    targetYear: 2030,
    levelUnit: "jobs",
    levelTiming: "may",
  },
];

export type StateSlug =
  | "maine"
  | "new-york"
  | "massachusetts"
  | "virginia"
  | "minnesota"
  | "vermont";

export type StateConfig = {
  slug: StateSlug;
  name: string;
  /** Postal code, for labels on narrow charts. */
  code: string;
  /** Replaces the shared intro, for a state that needs its own. */
  intro?: string;
  /** The state agency's projection, named in the card head and on the chart. */
  projectionName: { long: string; short: string; agency: string };
  /** Weeks of unemployment insurance paid per month in 2029. */
  unemploymentPostId: number;
  ownForecasts: StateForecastConfig[];
  /** Per-state copy for the top-section forecasts, by forecast key. */
  topEditorial?: Record<string, ForecastEditorial>;
};

export const STATES: StateConfig[] = [
  {
    slug: "maine",
    code: "ME",
    name: "Maine",
    projectionName: {
      long: "Maine DOL projection",
      short: "DOL projection",
      agency: "Maine DOL",
    },
    unemploymentPostId: 45841,
    ownForecasts: [
      {
        key: "registered-nurses",
        postId: 46675,
        title: "Registered nurse employment",
        heading: "Registered nurse employment, % change May 2025→May 2030",
        shortTitle: "Registered nurses",
        source: "BLS OEWS, May of each year",
        levelUnit: "jobs",
        levelTiming: "may",
        unit: "percentChange",
        targetYear: 2030,
      },
      {
        key: "customer-service-representatives",
        postId: 46677,
        title: "Customer service representative employment",
        heading:
          "Customer service representative employment, % change May 2025→May 2030",
        shortTitle: "Customer service representatives",
        source: "BLS OEWS, May of each year",
        levelUnit: "jobs",
        levelTiming: "may",
        unit: "percentChange",
        targetYear: 2030,
      },
    ],
  },
  {
    slug: "new-york",
    code: "NY",
    name: "New York",
    projectionName: {
      long: "NY DOL projection",
      short: "DOL projection",
      agency: "New York State DOL",
    },
    unemploymentPostId: 45837,
    ownForecasts: [
      {
        key: "finance-insurance-employment",
        postId: 46679,
        title: "Finance and insurance employment",
        heading: "Finance and insurance employment, % change 2025→2030",
        shortTitle: "Finance and insurance jobs",
        source: "BLS CES, annual averages",
        levelUnit: "jobs",
        unit: "percentChange",
        targetYear: 2030,
      },
    ],
  },
  {
    slug: "massachusetts",
    code: "MA",
    name: "Massachusetts",
    projectionName: {
      long: "Mass. LMI projection",
      short: "LMI projection",
      agency: "Massachusetts LMI",
    },
    unemploymentPostId: 45839,
    ownForecasts: [
      {
        key: "community-college-enrollment",
        postId: 46721,
        title: "Fall enrollment at community colleges",
        heading:
          "Fall enrollment at community colleges, % change fall 2025→fall 2027",
        shortTitle: "Community college enrollment",
        source: "Massachusetts DHE, fall headcount",
        levelUnit: "students",
        levelTiming: "fall",
        unit: "percentChange",
        targetYear: 2027,
      },
      {
        key: "business-ai-use",
        postId: 46672,
        regionLabel: "Massachusetts",
        title: "Employer businesses reporting AI use",
        heading: "Employer businesses reporting AI use, Q4 2027",
        shortTitle: "Businesses using AI",
        source: "Census BTOS, average of the fourth-quarter survey rounds",
        unit: "percent",
        targetYear: 2027,
      },
    ],
  },
  {
    slug: "virginia",
    code: "VA",
    name: "Virginia",
    projectionName: {
      long: "Virginia Works projection",
      short: "VA Works projection",
      agency: "Virginia Works",
    },
    unemploymentPostId: 45842,
    ownForecasts: [
      {
        key: "federal-employment",
        postId: 46713,
        title: "Federal government employment",
        heading: "Federal government employment, % change 2025→2027",
        shortTitle: "Federal jobs",
        source: "BLS CES, annual averages",
        levelUnit: "jobs",
        unit: "percentChange",
        targetYear: 2027,
      },
      {
        key: "information-security-analysts",
        postId: 46678,
        title: "Information security analyst employment",
        heading:
          "Information security analyst employment, % change May 2025→May 2030",
        shortTitle: "Information security analysts",
        source:
          "BLS OEWS, May of each year, from 2019 when the job code was created",
        levelUnit: "jobs",
        levelTiming: "may",
        unit: "percentChange",
        targetYear: 2030,
      },
    ],
  },
  {
    slug: "minnesota",
    code: "MN",
    name: "Minnesota",
    projectionName: {
      long: "Minnesota DEED projection",
      short: "DEED projection",
      agency: "Minnesota DEED",
    },
    unemploymentPostId: 45840,
    ownForecasts: [],
  },
  {
    slug: "vermont",
    code: "VT",
    name: "Vermont",
    projectionName: {
      long: "Vermont DOL projection",
      short: "DOL projection",
      agency: "Vermont DOL",
    },
    unemploymentPostId: 46267,
    ownForecasts: [],
  },
];

export const UNEMPLOYMENT_KEY = "unemployment-insurance-weeks";

export const ALL_STATE_SLUGS = STATES.map((state) => state.slug);

export function getStateBySlug(slug: string): StateConfig | null {
  return STATES.find((state) => state.slug === slug) ?? null;
}

/** The state's top-section forecasts: the shared questions, then unemployment insurance. */
export function getTopForecasts(state: StateConfig): StateForecastConfig[] {
  return [
    ...SHARED_FORECASTS.map((forecast) => ({
      ...forecast,
      ...state.topEditorial?.[forecast.key],
      regionLabel: state.name,
    })),
    {
      key: UNEMPLOYMENT_KEY,
      postId: state.unemploymentPostId,
      title: "Weeks of unemployment insurance paid per month",
      heading:
        "Unemployment insurance, weeks of benefits paid per month in 2029",
      shortTitle: "Unemployment insurance",
      source: "US Department of Labor (ETA 5159), monthly average",
      unit: "weeks",
      targetYear: 2029,
      levelUnit: "weeks",
      ...state.topEditorial?.[UNEMPLOYMENT_KEY],
    },
  ];
}

export const ALL_STATE_POST_IDS = Array.from(
  new Set([
    ...SHARED_FORECASTS.map((forecast) => forecast.postId),
    ...STATES.flatMap((state) => [
      state.unemploymentPostId,
      ...state.ownForecasts.map((forecast) => forecast.postId),
    ]),
  ])
);
