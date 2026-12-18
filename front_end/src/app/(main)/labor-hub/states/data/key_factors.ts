import { type StateSlug } from "./states";

/** Which way a factor pushes the forecast: higher, lower, or less certain. */
export type KeyFactorDirection = "up" | "down" | "uncertain";

/** How hard it pushes: fills the gauge's ring a third, two thirds or whole. */
export type KeyFactorStrength = "low" | "medium" | "high";

export type StateKeyFactor = {
  /** One sentence, under about 15 words. */
  text: string;
  direction: KeyFactorDirection;
  strength?: KeyFactorStrength;
};

/**
 * What's driving each forecast, by state (each state sees only its own), then
 * forecast key: 4–5 factors, most important first. Christian writes them from
 * the Pros' comments. English only, like the rest of the editorial copy.
 *
 * Forecast keys: young-worker-hires, nonfarm-employment,
 * office-admin-employment, unemployment-insurance-weeks, and each state's own
 * keys in states.ts.
 */
export const KEY_FACTORS: Partial<
  Record<StateSlug, Partial<Record<string, StateKeyFactor[]>>>
> = {
  maine: {
    "young-worker-hires": [
      {
        text: "Hiring of this age group fell about 14% in Maine from 2022 to 2025.",
        direction: "down",
      },
      {
        text: "Maine’s decline has been steady year to year, so Pros expect it to continue.",
        direction: "down",
      },
      {
        text: "AI is already reducing entry-level hiring, and Pros expect that to continue.",
        direction: "down",
      },
      {
        text: "One Pro thinks 2027 is too soon for AI to change overall hiring much.",
        direction: "up",
      },
    ],
    "nonfarm-employment": [
      {
        text: "Maine’s working-age population is shrinking, which limits job growth.",
        direction: "down",
      },
      {
        text: "Maine’s job count was flat in 2026 through October.",
        direction: "down",
      },
      {
        text: "Fewer of Maine’s jobs are in the industries most exposed to AI.",
        direction: "up",
      },
      {
        text: "Pros expect AI to lower the share of people with jobs through 2030.",
        direction: "down",
      },
      {
        text: "A recession could cut jobs sharply; a surprise jobs boom is much less likely.",
        direction: "uncertain",
      },
    ],
    "office-admin-employment": [
      {
        text: "These jobs were shrinking before AI, and the decline has sped up since 2019.",
        direction: "down",
      },
      {
        text: "Office work is about 1.7 times as exposed to AI as the average job.",
        direction: "down",
      },
      {
        text: "Maine’s total job count is expected to be flat or lower, which removes a cushion.",
        direction: "down",
      },
      {
        text: "The official count blends three years of surveys, so late changes show up only in part.",
        direction: "up",
      },
    ],
    "unemployment-insurance-weeks": [
      {
        text: "Only about 20% of Maine workers are in jobs at high risk from AI.",
        direction: "down",
      },
      {
        text: "Tourism is more than a sixth of Maine’s jobs and would suffer if incomes fall elsewhere.",
        direction: "up",
      },
      {
        text: "Claims are so low now that even a mild shock would move the number a lot.",
        direction: "uncertain",
      },
      {
        text: "People who are never hired can’t claim benefits, so some AI harm won’t show up here.",
        direction: "down",
      },
    ],
    "registered-nurses": [
      {
        text: "Maine’s Department of Labor projects about 3.3% growth over five years.",
        direction: "up",
      },
      {
        text: "Maine’s population is aging, which raises demand for nursing care.",
        direction: "up",
      },
      {
        text: "Few nursing tasks are exposed to AI; the work is hands-on.",
        direction: "up",
      },
      {
        text: "About 90% of openings replace nurses who retire or leave, and training capacity is limited.",
        direction: "down",
      },
      {
        text: "Maine’s health care payrolls grew only about 0.4% in the year to May 2026.",
        direction: "down",
      },
    ],
    "customer-service-representatives": [
      {
        text: "These jobs are among the easiest for AI to take over.",
        direction: "down",
      },
      {
        text: "Maine lost many of these jobs from 2019 to 2024, before recent AI advances.",
        direction: "down",
      },
      {
        text: "Official projections have underestimated recent losses, so Pros forecast a steeper drop.",
        direction: "down",
      },
      {
        text: "Some remaining jobs may last because US-based service is a selling point.",
        direction: "up",
      },
    ],
  },
  "new-york": {
    "young-worker-hires": [
      {
        text: "New York is the only state here where this hiring rose in the last two years.",
        direction: "up",
      },
      {
        text: "Hiring is still about 13% below its 2022 peak.",
        direction: "down",
      },
      {
        text: "AI is already reducing entry-level hiring, and Pros expect that to continue.",
        direction: "down",
      },
      {
        text: "New York’s numbers swing more from year to year than other states’.",
        direction: "uncertain",
      },
    ],
    "nonfarm-employment": [
      {
        text: "New York’s job market is less tied to national recessions than the other states’.",
        direction: "up",
      },
      {
        text: "It gets the biggest lift from fast-growing industries.",
        direction: "up",
      },
      {
        text: "The share of New Yorkers with jobs hasn’t started falling, unlike in the other states.",
        direction: "up",
      },
      {
        text: "Pros expect AI to start lowering that share by 2030.",
        direction: "down",
      },
      {
        text: "Jobs grew only about 0.2% in 2026 through October.",
        direction: "down",
      },
    ],
    "office-admin-employment": [
      {
        text: "New York was already losing these jobs faster than other states, for reasons unrelated to AI.",
        direction: "down",
      },
      {
        text: "Office work is about 1.7 times as exposed to AI as the average job.",
        direction: "down",
      },
      {
        text: "New York’s stronger outlook for total jobs softens the decline.",
        direction: "up",
      },
      {
        text: "The official count blends three years of surveys, so late changes show up only in part.",
        direction: "up",
      },
    ],
    "unemployment-insurance-weeks": [
      {
        text: "Finance and corporate headquarters make New York sensitive to economy-wide shocks.",
        direction: "up",
      },
      {
        text: "Unemployment has been below 5% for over four years, which rarely lasts.",
        direction: "up",
      },
      {
        text: "In past downturns, New York’s claims peaked lower than other states’.",
        direction: "down",
      },
      {
        text: "People who are never hired can’t claim benefits, so some AI harm won’t show up here.",
        direction: "down",
      },
    ],
    "finance-insurance-employment": [
      {
        text: "These jobs have grown about 1% a year since 2010.",
        direction: "up",
      },
      {
        text: "The count has risen every year since 2021, including 2026 through October.",
        direction: "up",
      },
      {
        text: "AI can do more of the market analysis and investment work, which slows growth.",
        direction: "down",
      },
      {
        text: "Past five-year stretches saw big swings, and a market crash would cut jobs.",
        direction: "uncertain",
      },
      {
        text: "Pros leave a small chance of a drop of more than 20% if AI advances fast.",
        direction: "down",
      },
    ],
  },
  massachusetts: {
    "young-worker-hires": [
      {
        text: "Hiring fell about 22% from 2022 to 2025, the steepest drop of the six states.",
        direction: "down",
      },
      {
        text: "AI is already reducing entry-level hiring, and Pros expect that to continue.",
        direction: "down",
      },
      {
        text: "Workers are staying in their jobs longer, which slows new hiring.",
        direction: "down",
      },
      {
        text: "One Pro thinks 2027 is too soon for AI to change overall hiring much.",
        direction: "up",
      },
    ],
    "nonfarm-employment": [
      {
        text: "The share of Massachusetts residents with jobs has fallen two years in a row.",
        direction: "down",
      },
      {
        text: "Pros see Massachusetts as highly exposed to AI because of its white-collar job mix.",
        direction: "down",
      },
      {
        text: "Jobs barely grew in 2026 through October, up about 0.1%.",
        direction: "down",
      },
      {
        text: "Population growth can add jobs even while the share of people working falls.",
        direction: "up",
      },
      {
        text: "A recession could cut jobs sharply; a surprise jobs boom is much less likely.",
        direction: "uncertain",
      },
    ],
    "office-admin-employment": [
      {
        text: "These jobs were shrinking before AI, and the decline has sped up since 2019.",
        direction: "down",
      },
      {
        text: "Massachusetts has a large share of white-collar work that AI can reach.",
        direction: "down",
      },
      {
        text: "Office work is about 1.7 times as exposed to AI as the average job.",
        direction: "down",
      },
      {
        text: "The official count blends three years of surveys, so late changes show up only in part.",
        direction: "up",
      },
    ],
    "unemployment-insurance-weeks": [
      {
        text: "Massachusetts has the highest benefit take-up of the six states and pays up to 30 weeks.",
        direction: "up",
      },
      {
        text: "Much of its workforce does remote professional and tech work that AI can reach.",
        direction: "up",
      },
      {
        text: "Its colleges employ a larger share of workers than any state’s, and enrollment could fall.",
        direction: "up",
      },
      {
        text: "People who are never hired can’t claim benefits, so some AI harm won’t show up here.",
        direction: "down",
      },
    ],
    "community-college-enrollment": [
      {
        text: "Free tuition reversed years of falling enrollment.",
        direction: "up",
      },
      {
        text: "Growth has slowed since then, a sign that most interested students have enrolled.",
        direction: "down",
      },
      { text: "The college-age population is shrinking.", direction: "down" },
      {
        text: "If AI costs jobs, more adults may enroll to retrain.",
        direction: "up",
      },
    ],
    "business-ai-use": [
      {
        text: "Nationally, the share rose from 17.3% to 24.6% in a year, at a steady pace.",
        direction: "up",
      },
      {
        text: "Massachusetts has run slightly above the national rate.",
        direction: "up",
      },
      { text: "Businesses that start using AI rarely stop.", direction: "up" },
      {
        text: "Many small businesses see no reason to change how they work.",
        direction: "down",
      },
      {
        text: "Massachusetts readings jump around from one survey to the next.",
        direction: "uncertain",
      },
    ],
  },
  virginia: {
    "young-worker-hires": [
      {
        text: "Hiring of this age group fell about 16% in Virginia from 2022 to 2025.",
        direction: "down",
      },
      {
        text: "AI is already reducing entry-level hiring, and Pros expect that to continue.",
        direction: "down",
      },
      {
        text: "Workers are staying in their jobs longer, which slows new hiring.",
        direction: "down",
      },
      {
        text: "A national survey points to more hiring of new graduates, a small part of this group.",
        direction: "up",
      },
    ],
    "nonfarm-employment": [
      {
        text: "Virginia’s job count fell about 0.9% in 2026 through October, the weakest of the six states.",
        direction: "down",
      },
      {
        text: "Virginia has the highest share of federal jobs of the six states.",
        direction: "down",
      },
      {
        text: "Its workforce is among the most exposed to AI.",
        direction: "down",
      },
      {
        text: "Population growth can add jobs even while the share of people working falls.",
        direction: "up",
      },
      {
        text: "Virginia’s job market tracks national booms and recessions closely.",
        direction: "uncertain",
      },
    ],
    "office-admin-employment": [
      {
        text: "These jobs were shrinking before AI, and the decline has sped up since 2019.",
        direction: "down",
      },
      {
        text: "Federal job cuts weigh on Virginia’s office jobs, and Pros expect that to persist for now.",
        direction: "down",
      },
      {
        text: "Office work is about 1.7 times as exposed to AI as the average job.",
        direction: "down",
      },
      {
        text: "The official count blends three years of surveys, so late changes show up only in part.",
        direction: "up",
      },
    ],
    "unemployment-insurance-weeks": [
      {
        text: "About 27% of Virginia workers hold jobs at high risk from AI, the most of the six.",
        direction: "up",
      },
      {
        text: "Federal contracting makes Virginia’s claims the most sensitive to economic shocks.",
        direction: "up",
      },
      {
        text: "Virginia has the lowest benefit take-up and the shortest benefit period of the six states.",
        direction: "down",
      },
      {
        text: "Unemployment is still below 4% despite federal layoffs.",
        direction: "down",
      },
    ],
    "federal-employment": [
      {
        text: "After the 2025 cuts, federal jobs held near 170,000 through 2026, about 9% below 2025.",
        direction: "down",
      },
      {
        text: "The easy cuts and resignations came in 2025, so further cuts look harder.",
        direction: "up",
      },
      { text: "Some of the lost positions may be refilled.", direction: "up" },
      {
        text: "Pros see deep new cuts as unlikely under the Congress seated in 2027.",
        direction: "up",
      },
      {
        text: "Pros expect little growth in federal jobs before 2029.",
        direction: "down",
      },
    ],
    "information-security-analysts": [
      {
        text: "BLS projects about 21% national growth for this job over ten years.",
        direction: "up",
      },
      {
        text: "Growth in Virginia slowed sharply from 2023 to 2025 after years of fast gains.",
        direction: "down",
      },
      {
        text: "Wider use of AI may create more security work.",
        direction: "up",
      },
      {
        text: "AI makes each analyst more productive, so fewer may be needed.",
        direction: "down",
      },
      {
        text: "Pros leave a small chance of AI-driven job losses, smaller here than in other fields.",
        direction: "uncertain",
      },
    ],
  },
  minnesota: {
    "young-worker-hires": [
      {
        text: "Hiring of this age group fell about 18% in Minnesota from 2022 to 2025.",
        direction: "down",
      },
      {
        text: "AI is already reducing entry-level hiring, and Pros expect that to continue.",
        direction: "down",
      },
      {
        text: "Workers are staying in their jobs longer, which slows new hiring.",
        direction: "down",
      },
      {
        text: "One Pro thinks 2027 is too soon for AI to change overall hiring much.",
        direction: "up",
      },
    ],
    "nonfarm-employment": [
      {
        text: "Minnesota added almost 1% more jobs in 2026, the strongest start of the six states.",
        direction: "up",
      },
      {
        text: "Few Minnesota jobs depend on the federal government.",
        direction: "up",
      },
      {
        text: "Pros expect AI to lower the share of people with jobs through 2030.",
        direction: "down",
      },
      {
        text: "The share of Minnesota residents with jobs fell from 2024 to 2025.",
        direction: "down",
      },
      {
        text: "Minnesota’s job market tracks national booms and recessions closely.",
        direction: "uncertain",
      },
    ],
    "office-admin-employment": [
      {
        text: "These jobs were shrinking before AI, and the decline has sped up since 2019.",
        direction: "down",
      },
      {
        text: "Office work is about 1.7 times as exposed to AI as the average job.",
        direction: "down",
      },
      {
        text: "Minnesota’s stronger outlook for total jobs softens the decline.",
        direction: "up",
      },
      {
        text: "The official count blends three years of surveys, so late changes show up only in part.",
        direction: "up",
      },
    ],
    "unemployment-insurance-weeks": [
      {
        text: "Only about 22% of Minnesota workers are in jobs at high risk from AI.",
        direction: "down",
      },
      {
        text: "Minnesota’s claims rise sharply in downturns, and benefit take-up is high.",
        direction: "up",
      },
      {
        text: "Claims have been climbing back to normal after an unusually low 2022.",
        direction: "up",
      },
      {
        text: "People who are never hired can’t claim benefits, so some AI harm won’t show up here.",
        direction: "down",
      },
    ],
  },
  vermont: {
    "young-worker-hires": [
      {
        text: "Hiring of this age group fell more than 17% in Vermont from 2022 to 2025.",
        direction: "down",
      },
      {
        text: "Vermont’s decline has been steady year to year, so Pros expect it to continue.",
        direction: "down",
      },
      {
        text: "AI is already reducing entry-level hiring, and Pros expect that to continue.",
        direction: "down",
      },
      {
        text: "One Pro thinks 2027 is too soon for AI to change overall hiring much.",
        direction: "up",
      },
    ],
    "nonfarm-employment": [
      {
        text: "Vermont’s working-age population is shrinking, leaving little room to recover from a slowdown.",
        direction: "down",
      },
      {
        text: "Vermont’s job count slipped in 2026 through October.",
        direction: "down",
      },
      {
        text: "Fewer of Vermont’s jobs are in the industries most exposed to AI.",
        direction: "up",
      },
      {
        text: "Pros expect AI to lower the share of people with jobs through 2030.",
        direction: "down",
      },
      {
        text: "A recession could cut jobs sharply; a surprise jobs boom is much less likely.",
        direction: "uncertain",
      },
    ],
    "office-admin-employment": [
      {
        text: "These jobs were shrinking before AI, and the decline has sped up since 2019.",
        direction: "down",
      },
      {
        text: "Vermont’s limited labor supply adds to the decline.",
        direction: "down",
      },
      {
        text: "Office work is about 1.7 times as exposed to AI as the average job.",
        direction: "down",
      },
      {
        text: "The official count blends three years of surveys, so late changes show up only in part.",
        direction: "up",
      },
    ],
    "unemployment-insurance-weeks": [
      {
        text: "Only about 19% of Vermont workers hold jobs at high risk from AI, the fewest of the six.",
        direction: "down",
      },
      {
        text: "Vermont’s labor force is smaller than it was 25 years ago, which keeps claims low.",
        direction: "down",
      },
      {
        text: "About 10% of Vermont jobs rely on tourism, which would suffer if incomes fall elsewhere.",
        direction: "up",
      },
      {
        text: "Generous weekly benefits mean more people who lose jobs file claims.",
        direction: "up",
      },
      {
        text: "Claims are so low now that a small change in count is a large change in percent.",
        direction: "uncertain",
      },
    ],
  },
};
