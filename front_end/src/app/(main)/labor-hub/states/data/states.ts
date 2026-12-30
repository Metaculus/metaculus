/**
 * AI Workforce Futures state pages: which forecasts each state shows, and how
 * each is titled. Copy here is English only, like the Global Health Monitor
 * editions; UI strings live in messages/. Public history, 2025 levels and
 * projections live in history.ts, keyed by region and forecast key; Christian's
 * key factors and Autocast forecasts live in key_factors.ts and
 * autocast_forecasts.ts, keyed by state and forecast key.
 */

export type ForecastUnit = "percentChange" | "percent" | "weeks";

/** What a level line counts ("About 64,200 jobs in May 2030"). */
export type LevelUnit = "jobs" | "hires" | "weeks" | "students";

/** When in the year the source measures the level. */
export type LevelTiming = "may" | "fall";

export type StateForecastConfig = {
  key: string;
  postId: number;
  /** The state's region in a group post (one sub-question per region). */
  regionLabel?: string;
  /**
   * A group post's sub-question IDs by region. Sub-question labels are
   * translated per locale, so regions are matched by ID, never by label.
   */
  regionQuestionIds?: Record<string, number>;
  title: string;
  /** The card heading, with the period ("…, % change May 2025 to May 2030"). */
  heading: string;
  /** The summary tile label. */
  shortTitle: string;
  /** A shorter label for the jump link at the top of the page; the tile label when left out. */
  navLabel?: string;
  /** A one-line definition under the heading, when a term needs one. */
  definition?: string;
  unit: ForecastUnit;
  targetYear: number;
  levelUnit?: LevelUnit;
  levelTiming?: LevelTiming;
  /** Short source note for the chart ("BLS OEWS, May of each year"). */
  source: string;
};

type SharedForecast = Omit<StateForecastConfig, "regionLabel">;

export const US_REGION_LABEL = "United States";

const SHARED_FORECASTS: SharedForecast[] = [
  {
    key: "young-worker-hires",
    postId: 46732,
    regionQuestionIds: {
      "United States": 46986,
      Maine: 46987,
      "New York": 46988,
      Massachusetts: 46989,
      Virginia: 46990,
      Minnesota: 47042,
      Vermont: 47043,
    },
    title: "Stable new hires of workers aged 22 to 34",
    heading:
      "Stable new hires ages 22 to 34 at private employers, % change 2025 to 2027",
    shortTitle: "Stable new hires, ages 22 to 34",
    navLabel: "Hiring",
    definition:
      "A stable hire stays with the same employer through the following quarter. People changing jobs count, along with first-time workers. The 2027 count covers people hired from October 2026 through September 2027.",
    source:
      "Census Bureau, Quarterly Workforce Indicators, yearly totals for private employers",
    unit: "percentChange",
    targetYear: 2027,
    levelUnit: "hires",
  },
  {
    key: "nonfarm-employment",
    postId: 46714,
    regionQuestionIds: {
      "United States": 46977,
      Maine: 46978,
      "New York": 46979,
      Massachusetts: 46980,
      Virginia: 46981,
      Minnesota: 47044,
      Vermont: 47045,
    },
    title: "Total nonfarm employment",
    heading: "Nonfarm payroll jobs, % change 2025 to 2030",
    shortTitle: "Nonfarm payroll jobs",
    navLabel: "All jobs",
    definition:
      "The annual average of jobs on employers’ payrolls. Someone on two payrolls counts twice. Farm jobs, private household jobs and the self-employed are left out.",
    source:
      "Bureau of Labor Statistics, Current Employment Statistics, annual averages",
    unit: "percentChange",
    targetYear: 2030,
    levelUnit: "jobs",
  },
  {
    key: "office-admin-employment",
    postId: 46674,
    regionQuestionIds: {
      "United States": 46934,
      Maine: 46935,
      "New York": 46937,
      Massachusetts: 46936,
      Virginia: 47048,
      Minnesota: 47046,
      Vermont: 47047,
    },
    title: "Office and administrative support employment",
    heading:
      "Office and administrative support jobs, % change May 2025 to May 2030",
    shortTitle: "Office and administrative support jobs",
    navLabel: "Office jobs",
    definition:
      "Includes receptionists, bookkeeping clerks, secretaries and customer service representatives in every industry. Counted each May.",
    source:
      "Bureau of Labor Statistics, Occupational Employment and Wage Statistics, May estimates. The chart starts in 2019 because earlier years used different occupation codes",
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
};

export const STATES: StateConfig[] = [
  {
    slug: "maine",
    code: "ME",
    name: "Maine",
    projectionName: {
      long: "At the state’s projected rate",
      short: "DOL projection",
      agency: "Maine Department of Labor",
    },
    unemploymentPostId: 45841,
    ownForecasts: [
      {
        key: "registered-nurses",
        postId: 46675,
        title: "Registered nurse employment",
        heading:
          "Registered nurse jobs in Maine, % change May 2025 to May 2030",
        shortTitle: "Registered nurses",
        navLabel: "Registered nurses",
        definition:
          "Counts registered nurse jobs at Maine workplaces each May. Replacing a nurse who leaves fills an opening without adding a job.",
        source:
          "Bureau of Labor Statistics, Occupational Employment and Wage Statistics, May estimates",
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
          "Customer service representative jobs in Maine, % change May 2025 to May 2030",
        shortTitle: "Customer service representatives",
        navLabel: "Customer service",
        definition:
          "Counts these jobs in every industry each May. They are also part of the office and administrative support total above.",
        source:
          "Bureau of Labor Statistics, Occupational Employment and Wage Statistics, May estimates",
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
      long: "At the state’s projected rate",
      short: "DOL projection",
      agency: "New York State Department of Labor",
    },
    unemploymentPostId: 45837,
    ownForecasts: [
      {
        key: "finance-insurance-employment",
        postId: 46679,
        title: "Finance and insurance employment",
        heading:
          "Finance and insurance jobs in New York State, % change 2025 to 2030",
        shortTitle: "Finance and insurance jobs",
        navLabel: "Finance and insurance",
        definition:
          "The annual average of all payroll jobs at finance and insurance employers, including people in support roles.",
        source:
          "Bureau of Labor Statistics, Current Employment Statistics, annual averages",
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
      long: "At the state’s projected rate",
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
          "Enrollment at Massachusetts public community colleges, % change fall 2025 to fall 2027",
        shortTitle: "Community college enrollment",
        navLabel: "Community colleges",
        definition:
          "The final fall count of undergraduates taking courses for credit, including dual enrollment and early college students.",
        source:
          "Massachusetts Department of Higher Education, final fall count of students enrolled for credit",
        levelUnit: "students",
        levelTiming: "fall",
        unit: "percentChange",
        targetYear: 2027,
      },
      {
        key: "business-ai-use",
        postId: 46672,
        regionLabel: "Massachusetts",
        regionQuestionIds: {
          "United States": 46926,
          Massachusetts: 46927,
        },
        title: "Employer businesses reporting AI use",
        heading:
          "Share of Massachusetts businesses with employees reporting AI use, October to December 2027",
        shortTitle: "Businesses using AI",
        navLabel: "Business use of AI",
        definition:
          "Businesses with employees report whether they used AI in any part of their business in the previous two weeks. The forecast averages the survey rounds from October through December 2027.",
        source:
          "Census Bureau, Business Trends and Outlook Survey, average of the survey rounds from October through December",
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
      long: "At the state’s projected rate",
      short: "VA Works projection",
      agency: "Virginia Works",
    },
    unemploymentPostId: 45842,
    ownForecasts: [
      {
        key: "federal-employment",
        postId: 46713,
        title: "Federal government employment",
        heading: "Federal government jobs in Virginia, % change 2025 to 2027",
        shortTitle: "Federal jobs",
        navLabel: "Federal jobs",
        definition:
          "The annual average of civilian federal payroll jobs located in Virginia, including Postal Service jobs. Private contractors and active-duty military are left out.",
        source:
          "Bureau of Labor Statistics, Current Employment Statistics, annual averages",
        levelUnit: "jobs",
        unit: "percentChange",
        targetYear: 2027,
      },
      {
        key: "information-security-analysts",
        postId: 46678,
        title: "Information security analyst employment",
        heading:
          "Information security analyst jobs in Virginia, % change May 2025 to May 2030",
        shortTitle: "Information security analysts",
        navLabel: "Information security",
        definition:
          "Counts information security analyst jobs in every industry at Virginia workplaces each May.",
        source:
          "Bureau of Labor Statistics, Occupational Employment and Wage Statistics, May estimates, shown from May 2019",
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
      long: "At the state’s projected rate",
      short: "DEED projection",
      agency: "Minnesota Department of Employment and Economic Development",
    },
    unemploymentPostId: 45840,
    ownForecasts: [],
  },
  {
    slug: "vermont",
    code: "VT",
    name: "Vermont",
    projectionName: {
      long: "At the state’s projected rate",
      short: "DOL projection",
      agency: "Vermont Department of Labor",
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

/** The region a group post's sub-question forecasts, or null if it isn't configured. */
export function regionOfQuestion(
  forecast: StateForecastConfig,
  questionId: number
): string | null {
  const entry = Object.entries(forecast.regionQuestionIds ?? {}).find(
    ([, id]) => id === questionId
  );
  return entry?.[0] ?? null;
}

/** The state's top-section forecasts: the shared questions, then unemployment insurance. */
export function getTopForecasts(state: StateConfig): StateForecastConfig[] {
  return [
    ...SHARED_FORECASTS.map((forecast) => ({
      ...forecast,
      regionLabel: state.name,
    })),
    {
      key: UNEMPLOYMENT_KEY,
      postId: state.unemploymentPostId,
      title: "Weeks of unemployment insurance paid per month",
      heading: "Unemployment insurance benefit weeks paid per month in 2029",
      shortTitle: "Unemployment insurance",
      navLabel: "Unemployment benefits",
      definition:
        "One person receiving four weeks of benefits counts as four benefit weeks. The monthly average covers the regular state program only.",
      source:
        "U.S. Department of Labor, report ETA 5159, monthly average of weeks paid under the regular state program",
      unit: "weeks",
      targetYear: 2029,
      levelUnit: "weeks",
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
