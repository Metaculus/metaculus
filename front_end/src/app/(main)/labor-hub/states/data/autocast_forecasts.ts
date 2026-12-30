import { type StateSlug } from "./states";

type AutocastForecastBase = {
  /** Short and plain, e.g. "New York City". A long one is cut in its pill; the tooltip has it whole. */
  label: string;
  /** The public Autocast question Christian sends. */
  url: string;
  /** When Christian took the value, YYYY-MM-DD. Not shown yet. */
  asOf?: string;
};

export type AutocastForecast = AutocastForecastBase &
  (
    | {
        type: "percentChange";
        /** Median % change, e.g. -11.2. */
        median: number;
        /** Likely range, % change. Only in the pill's tooltip. */
        lower?: number;
        upper?: number;
      }
    | {
        type: "probability";
        /** 0–100. */
        probability: number;
      }
  );

/** An Autocast forecast that fits no card: any unit, so the value is display text. */
export type AutocastExtraForecast = {
  /** Says what is forecast and for when, since no card gives it context. */
  label: string;
  url: string;
  /** The median as shown, e.g. "−2.8%" or "$19.5 billion". */
  value: string;
};

/**
 * Autocast's AI forecasts under each card, by state (each state sees only its
 * own), then forecast key, the same keys as KEY_FACTORS. Christian runs them,
 * makes them public and sends label, URL and value. English only, like the
 * rest of the editorial copy. A card with none shows no AI section. Ranges are
 * the middle 50%.
 */
export const AUTOCAST_FORECASTS: Partial<
  Record<StateSlug, Partial<Record<string, AutocastForecast[]>>>
> = {
  maine: {
    "young-worker-hires": [
      {
        label: "Health care and social assistance",
        url: "https://autocast.metaculus.com/questions/36881ef1-b4a1-4895-b20b-76ed46b2f95a",
        type: "percentChange",
        median: -2.4,
        lower: -7.3,
        upper: 2.2,
      },
      {
        label: "Retail",
        url: "https://autocast.metaculus.com/questions/c1446ac2-cb4e-4622-a4d7-a2470227c252",
        type: "percentChange",
        median: 0.4,
        lower: -6.8,
        upper: 7.7,
      },
    ],
    "nonfarm-employment": [
      {
        label: "Health care and social assistance",
        url: "https://autocast.metaculus.com/questions/e00966d8-535e-45ae-b3ee-6d515eda42d5",
        type: "percentChange",
        median: 3.8,
        lower: 1.3,
        upper: 6.6,
      },
    ],
    "office-admin-employment": [
      {
        label: "Bookkeeping and accounting clerks",
        url: "https://autocast.metaculus.com/questions/273fc5a3-fc72-458d-80fa-a13349e07eca",
        type: "percentChange",
        median: -8.8,
        lower: -17.3,
        upper: -1.2,
      },
    ],
  },
  "new-york": {
    "young-worker-hires": [
      {
        label: "New York City",
        url: "https://autocast.metaculus.com/questions/59de1835-9340-4a5c-ba90-bda33c01eb87",
        type: "percentChange",
        median: -2.1,
        lower: -8.8,
        upper: 3.7,
      },
      {
        label: "Rest of state",
        url: "https://autocast.metaculus.com/questions/8b44bcb0-205e-4d16-9224-1ce48e2166f3",
        type: "percentChange",
        median: -2.6,
        lower: -7.9,
        upper: 2,
      },
    ],
    "nonfarm-employment": [
      {
        label: "New York City",
        url: "https://autocast.metaculus.com/questions/a265aeae-d5c6-4d2e-9723-f9e743e494ad",
        type: "percentChange",
        median: 3,
        lower: -0.3,
        upper: 5.3,
      },
      {
        label: "Buffalo metro area",
        url: "https://autocast.metaculus.com/questions/5b2a96ab-fed2-4979-812f-8562bd4dbd3e",
        type: "percentChange",
        median: 0.2,
        lower: -2.1,
        upper: 2.2,
      },
      {
        label: "Rochester metro area",
        url: "https://autocast.metaculus.com/questions/b6b22307-7fac-4143-9a86-1f523bf5ca2d",
        type: "percentChange",
        median: 0.1,
        lower: -2.5,
        upper: 2.4,
      },
    ],
    "office-admin-employment": [
      {
        label: "Customer service representatives",
        url: "https://autocast.metaculus.com/questions/bb60cd63-6c6f-461e-a96b-b8a8635b5456",
        type: "percentChange",
        median: -12.9,
        lower: -21.3,
        upper: -6,
      },
    ],
    "finance-insurance-employment": [
      {
        label: "New York City",
        url: "https://autocast.metaculus.com/questions/01687c55-2530-4142-bcfd-4296ddd5c4a4",
        type: "percentChange",
        median: 0.2,
        lower: -5.1,
        upper: 4.7,
      },
    ],
    "unemployment-insurance-weeks": [
      {
        label: "Chance of a quarter 50% above 2025, in 2027 or 2028",
        url: "https://autocast.metaculus.com/questions/91f520a6-973f-41ad-8ec7-c8dd7cb6a238",
        type: "probability",
        probability: 24,
      },
    ],
  },
  massachusetts: {
    "young-worker-hires": [
      {
        label: "Health care and social assistance",
        url: "https://autocast.metaculus.com/questions/2395ddb3-8db1-4b7e-a135-5668058b9c2b",
        type: "percentChange",
        median: -7.3,
        lower: -13.6,
        upper: -0.5,
      },
      {
        label: "Professional and technical services",
        url: "https://autocast.metaculus.com/questions/3dda1cd5-40f8-4e61-ab1c-bfa6c29ffb81",
        type: "percentChange",
        median: -5.8,
        lower: -15,
        upper: 3.2,
      },
    ],
    "nonfarm-employment": [
      {
        label: "Construction",
        url: "https://autocast.metaculus.com/questions/f4aa55aa-b38c-4d33-b2cd-24d476e866fc",
        type: "percentChange",
        median: 2.7,
        lower: -4.1,
        upper: 9,
      },
    ],
  },
  virginia: {
    "young-worker-hires": [
      {
        label: "Professional and technical services",
        url: "https://autocast.metaculus.com/questions/345498ce-ab52-4726-97be-484f04016ae8",
        type: "percentChange",
        median: -6.8,
        lower: -15.3,
        upper: 1.7,
      },
      {
        label: "Health care and social assistance",
        url: "https://autocast.metaculus.com/questions/d195f5ea-a0df-47cf-8de5-20e102ab8324",
        type: "percentChange",
        median: -2.8,
        lower: -8.2,
        upper: 2.7,
      },
    ],
    "nonfarm-employment": [
      {
        label: "Total jobs, 2025 to 2027",
        url: "https://autocast.metaculus.com/questions/23cb8458-a808-473f-aaf8-a3c6cba8ab2a",
        type: "percentChange",
        median: 0.3,
        lower: -0.5,
        upper: 1.1,
      },
      {
        label: "Professional and technical services",
        url: "https://autocast.metaculus.com/questions/6e33a91d-911b-4965-8882-f358175a7583",
        type: "percentChange",
        median: -1.3,
        lower: -5.7,
        upper: 2.7,
      },
    ],
    "office-admin-employment": [
      {
        label: "Customer service representatives",
        url: "https://autocast.metaculus.com/questions/f3f43f47-d0fd-4871-90b1-bb2652e00b2e",
        type: "percentChange",
        median: -16.8,
        lower: -26.2,
        upper: -8,
      },
    ],
  },
  minnesota: {
    "young-worker-hires": [
      {
        label: "Health care and social assistance",
        url: "https://autocast.metaculus.com/questions/3a32df8c-6988-4a2d-bc1c-886fba852173",
        type: "percentChange",
        median: -3.1,
        lower: -9.3,
        upper: 2.7,
      },
      {
        label: "Finance and insurance",
        url: "https://autocast.metaculus.com/questions/6f369ff5-07d5-4b0b-b744-1e56729900c3",
        type: "percentChange",
        median: -9.5,
        lower: -19.1,
        upper: 0,
      },
      {
        label: "Professional and technical services",
        url: "https://autocast.metaculus.com/questions/8c274b13-c67a-421c-8019-9749c5b4439e",
        type: "percentChange",
        median: -5.9,
        lower: -15.3,
        upper: 2.8,
      },
    ],
    "nonfarm-employment": [
      {
        label: "Health care and social assistance",
        url: "https://autocast.metaculus.com/questions/5ec2c0b3-3af0-4864-8fde-a17f7126eb42",
        type: "percentChange",
        median: 7,
        lower: 3.7,
        upper: 10,
      },
      {
        label: "Manufacturing",
        url: "https://autocast.metaculus.com/questions/df872115-e53a-4f37-be75-84e9a28752ab",
        type: "percentChange",
        median: -0.1,
        lower: -4.4,
        upper: 3.4,
      },
      {
        label: "Finance and insurance",
        url: "https://autocast.metaculus.com/questions/8d9efa7b-2a09-43be-a953-2d49101fab24",
        type: "percentChange",
        median: -6.6,
        lower: -12,
        upper: -2.2,
      },
      {
        label: "Insurance carriers",
        url: "https://autocast.metaculus.com/questions/c3b0ab9e-c62c-437e-8e24-ff443827dc4e",
        type: "percentChange",
        median: -6.9,
        lower: -11.7,
        upper: -2.6,
      },
      {
        label: "Professional and technical services",
        url: "https://autocast.metaculus.com/questions/c289b4a8-7c99-485d-bf91-c539a853d14e",
        type: "percentChange",
        median: -0.5,
        lower: -5,
        upper: 3.4,
      },
      {
        label: "Computer systems design, 2025 to 2027",
        url: "https://autocast.metaculus.com/questions/392f4d60-1bc1-4cd2-a054-b22bb537b3bd",
        type: "percentChange",
        median: -4.3,
        lower: -7.5,
        upper: -1.2,
      },
      {
        label: "Information sector",
        url: "https://autocast.metaculus.com/questions/3ddf4bb7-1653-4a56-98fa-168066a153e0",
        type: "percentChange",
        median: -9.7,
        lower: -14.8,
        upper: -4.9,
      },
      {
        label: "Nursing and residential care",
        url: "https://autocast.metaculus.com/questions/31415dc2-2d3d-496f-9dd7-bd9871e7e50b",
        type: "percentChange",
        median: 9,
        lower: 5.6,
        upper: 12.1,
      },
      {
        label: "Medical equipment manufacturing",
        url: "https://autocast.metaculus.com/questions/85992c48-7732-4fc2-8a64-b4f9f5ad38aa",
        type: "percentChange",
        median: 5.7,
        lower: 0.2,
        upper: 10.9,
      },
      {
        label: "Construction",
        url: "https://autocast.metaculus.com/questions/021f01c7-5c88-4f12-8748-b63db3dde4da",
        type: "percentChange",
        median: 5.5,
        lower: -0.2,
        upper: 10.3,
      },
      {
        label: "Local government education",
        url: "https://autocast.metaculus.com/questions/7645f779-fade-475a-9412-609bd18d9de9",
        type: "percentChange",
        median: -0.8,
        lower: -3.4,
        upper: 1.7,
      },
      {
        label:
          "Chance of a year-long 5% drop in information, finance and professional jobs",
        url: "https://autocast.metaculus.com/questions/181e152c-8b02-4846-aa75-6665432fa52c",
        type: "probability",
        probability: 45,
      },
    ],
  },
  vermont: {
    "young-worker-hires": [
      {
        label: "Retail",
        url: "https://autocast.metaculus.com/questions/623cd6a7-893b-4138-b6fe-d263aa200680",
        type: "percentChange",
        median: -4.4,
        lower: -10.2,
        upper: 1.4,
      },
    ],
    "nonfarm-employment": [
      {
        label: "Health care and social assistance",
        url: "https://autocast.metaculus.com/questions/f0a0b9c7-4f8a-4dc1-9fa7-0e031c777a65",
        type: "percentChange",
        median: 3.3,
        lower: 0.3,
        upper: 6.3,
      },
      {
        label: "Manufacturing",
        url: "https://autocast.metaculus.com/questions/058fec75-c4db-40fb-a079-87c0596a00ba",
        type: "percentChange",
        median: -1.8,
        lower: -5.8,
        upper: 1.7,
      },
      {
        label: "Construction",
        url: "https://autocast.metaculus.com/questions/9ab1cdd4-3be9-4d19-a331-128b4d0b74d8",
        type: "percentChange",
        median: 2.1,
        lower: -3.6,
        upper: 6.9,
      },
      {
        label: "Leisure and hospitality",
        url: "https://autocast.metaculus.com/questions/d686e7a0-accf-41b0-98ee-46f44beddafa",
        type: "percentChange",
        median: 1.1,
        lower: -2.8,
        upper: 4.6,
      },
    ],
  },
};

/**
 * Autocast forecasts on topics a state raised that fit no card, grouped by
 * topic. They show in their own section above "About these forecasts".
 */
export const AUTOCAST_EXTRA_FORECASTS: Partial<
  Record<StateSlug, { topic: string; forecasts: AutocastExtraForecast[] }[]>
> = {
  virginia: [
    {
      topic: "Occupations",
      forecasts: [
        {
          label: "Software developer jobs, May 2025 to May 2030",
          url: "https://autocast.metaculus.com/questions/6527b3a1-e29a-4224-8153-fbb1c7826ee7",
          value: "−2.8%",
        },
      ],
    },
    {
      topic: "Regional comparisons",
      forecasts: [
        {
          label: "Federal jobs in Maryland, 2025 to 2027",
          url: "https://autocast.metaculus.com/questions/60499a06-a868-47cb-aa79-977f8cc5fdce",
          value: "−13.0%",
        },
        {
          label: "Federal jobs in Washington, D.C., 2025 to 2027",
          url: "https://autocast.metaculus.com/questions/3a295f6b-d798-4f86-a007-d32bb97415d9",
          value: "−13.4%",
        },
      ],
    },
  ],
  minnesota: [
    {
      topic: "Occupations",
      forecasts: [
        {
          label: "Business and financial operations jobs, May 2025 to May 2030",
          url: "https://autocast.metaculus.com/questions/4f2be7f7-48eb-4445-91bd-65b6ed7626a6",
          value: "−1.6%",
        },
        {
          label:
            "Market research analysts and marketing specialists, May 2025 to May 2030",
          url: "https://autocast.metaculus.com/questions/423e1847-c964-4dd9-97aa-816a02537875",
          value: "−1.4%",
        },
        {
          label: "Computer and mathematical jobs, May 2025 to May 2030",
          url: "https://autocast.metaculus.com/questions/2430795e-2215-41e5-833c-36a524adf3d3",
          value: "−4.5%",
        },
        {
          label: "Nursing assistant jobs, May 2025 to May 2030",
          url: "https://autocast.metaculus.com/questions/cccdb45e-edbc-4ced-819d-d0fcedb93ada",
          value: "+2.5%",
        },
        {
          label: "Nurse practitioner jobs, May 2025 to May 2030",
          url: "https://autocast.metaculus.com/questions/29894145-1445-46c8-a018-f1951c9545f4",
          value: "+26.3%",
        },
        {
          label: "Medical records specialist jobs, May 2025 to May 2030",
          url: "https://autocast.metaculus.com/questions/d7142a2f-aadc-4a23-b109-2e357a8d9f50",
          value: "−2.7%",
        },
      ],
    },
    {
      topic: "Wages and turnover",
      forecasts: [
        {
          label:
            "Nursing assistants’ median hourly pay after inflation, 2025 to 2028",
          url: "https://autocast.metaculus.com/questions/01c8ce12-ba74-4a00-9758-4fef5b8549d8",
          value: "+3.0%",
        },
        {
          label: "Turnover in nursing and residential care facilities, 2027",
          url: "https://autocast.metaculus.com/questions/7f2c8a53-411d-4804-b4cd-8e220d84eb38",
          value: "11.2%",
        },
        {
          label: "Average weekly wage, 2025 to 2027",
          url: "https://autocast.metaculus.com/questions/dd6d34ff-5460-4dd2-99bb-a7a756189fb8",
          value: "+6.9%",
        },
        {
          label: "Private-sector hourly pay after inflation, 2025 to 2027",
          url: "https://autocast.metaculus.com/questions/93e3585f-cab6-418e-a718-449b8ec84462",
          value: "−2.5%",
        },
        {
          label: "10th-percentile hourly pay relative to the median, May 2030",
          url: "https://autocast.metaculus.com/questions/b03c3eeb-1da5-44ca-af23-d5e85b131abe",
          value: "59.1%",
        },
      ],
    },
    {
      topic: "Revenue and headquarters",
      forecasts: [
        {
          label: "Individual income tax collections, fiscal year 2029",
          url: "https://autocast.metaculus.com/questions/3f7be082-0a98-4ae2-8769-f382b0e8da4e",
          value: "$19.5 billion",
        },
        {
          label: "Fortune 500 companies based in Minnesota, 2028",
          url: "https://autocast.metaculus.com/questions/403a7bdf-9ed1-4c28-8de7-fad848fe81c6",
          value: "18",
        },
      ],
    },
    {
      topic: "Labor market",
      forecasts: [
        {
          label: "Unemployment rate gap between Minnesota and the nation, 2027",
          url: "https://autocast.metaculus.com/questions/1010770c-201a-4366-a2ab-f48d8b3b5d76",
          value: "+0.3 points",
        },
        {
          label: "Workers covered by mass layoff notices, 2027",
          url: "https://autocast.metaculus.com/questions/70105fce-2866-4ee8-8459-7e3e8ab8c32d",
          value: "4,100",
        },
        {
          label:
            "Unemployment at ages 25 to 64 with at least a bachelor’s degree",
          url: "https://autocast.metaculus.com/questions/89f3ad41-25b5-4df5-b6ad-42b41f6f9465",
          value: "2.8%",
        },
        {
          label: "2027 bachelor’s graduates working in Minnesota a year later",
          url: "https://autocast.metaculus.com/questions/47cec259-fc5e-40cd-971c-8e2cc157ad45",
          value: "68.0%",
        },
        {
          label: "Job vacancies in the second quarter of 2027",
          url: "https://autocast.metaculus.com/questions/4983bb47-a663-4386-ad6f-281b8922e320",
          value: "104,200",
        },
      ],
    },
    {
      topic: "Labor supply",
      forecasts: [
        {
          label: "Labor force size, 2028",
          url: "https://autocast.metaculus.com/questions/8218e070-71c3-4a3a-8f49-d4113aaf86b8",
          value: "3,143,700",
        },
        {
          label: "Labor force participation, 2028",
          url: "https://autocast.metaculus.com/questions/419f076c-7a4a-469b-bdf7-272b88bf5805",
          value: "66.5%",
        },
        {
          label: "Labor force participation at ages 45 to 54, 2028",
          url: "https://autocast.metaculus.com/questions/9b23ce92-de38-4f9d-a1ef-7bab00b5a504",
          value: "88.1%",
        },
        {
          label: "Net international migration, July 2027 to June 2028",
          url: "https://autocast.metaculus.com/questions/f55766e9-114d-4a92-bc14-fbcd573a1dd1",
          value: "−400",
        },
      ],
    },
    {
      topic: "Education and training",
      forecasts: [
        {
          label: "Active registered apprentices, December 31, 2028",
          url: "https://autocast.metaculus.com/questions/389d3680-1138-40b0-a4cf-2897b341cfae",
          value: "12,800",
        },
        {
          label: "Minnesota State fall enrollment, 2025 to 2027",
          url: "https://autocast.metaculus.com/questions/feed6c80-f9b2-4598-9b06-cd54917db068",
          value: "−0.2%",
        },
        {
          label: "Students per school counselor, 2027 to 2028",
          url: "https://autocast.metaculus.com/questions/d92deaa1-6413-437c-b9c3-41ade695b36e",
          value: "524",
        },
      ],
    },
    {
      topic: "AI use and effects",
      forecasts: [
        {
          label: "Business use of AI, fourth quarter of 2027",
          url: "https://autocast.metaculus.com/questions/04d6d2c0-68d7-4312-bbb0-7cc5d764ff37",
          value: "34.1%",
        },
        {
          label:
            "Workforce professionals reporting AI effects on clients, January 2028",
          url: "https://autocast.metaculus.com/questions/77432051-d5db-4a48-887e-8b643b42dc29",
          value: "57.8%",
        },
      ],
    },
  ],
};
