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
        text: "Stable hiring fell 14% in Maine from 2022 to 2025.",
        direction: "down",
      },
      {
        text: "Hiring fell three years running, though each decline was smaller.",
        direction: "down",
      },
      {
        text: "One forecaster expects AI to reduce hiring for entry-level jobs.",
        direction: "down",
      },
      {
        text: "Another expects little effect on overall hiring by 2027.",
        direction: "up",
      },
    ],
    "nonfarm-employment": [
      {
        text: "Maine’s shrinking working-age population limits job growth.",
        direction: "down",
      },
      {
        text: "Maine’s forecasting commission expects little change in employment through 2031.",
        direction: "down",
      },
      {
        text: "Maine’s mix of industries could limit job losses from automation.",
        direction: "up",
      },
      {
        text: "A recession could cut jobs across many industries.",
        direction: "uncertain",
      },
    ],
    "office-admin-employment": [
      {
        text: "Maine lost 9% of office support jobs between May 2019 and May 2025.",
        direction: "down",
      },
      {
        text: "Automating routine office work could leave employers needing fewer clerks.",
        direction: "down",
      },
      {
        text: "One forecaster expects weak overall job growth to limit office hiring.",
        direction: "down",
      },
      {
        text: "Another expects fewer losses from automation because Maine relies less on call centers.",
        direction: "up",
      },
    ],
    "unemployment-insurance-weeks": [
      {
        text: "A drop in out-of-state tourism could lead to layoffs in Maine.",
        direction: "up",
      },
      {
        text: "One forecaster puts Maine among the states least exposed to automation.",
        direction: "down",
      },
      {
        text: "First-time job seekers usually lack the work history to qualify for benefits.",
        direction: "down",
      },
      {
        text: "How many workers still receive benefits in 2029 depends on when layoffs occur.",
        direction: "uncertain",
      },
    ],
    "registered-nurses": [
      {
        text: "Maine’s projected rate implies about 3.3% growth in registered nurse jobs over five years.",
        direction: "up",
      },
      {
        text: "Maine’s aging population raises demand for nursing care.",
        direction: "up",
      },
      {
        text: "Much of nurses’ hands-on care is hard to automate.",
        direction: "up",
      },
      {
        text: "About nine in ten projected openings replace nurses who leave.",
        direction: "down",
      },
      {
        text: "One forecaster expects limited training capacity to slow growth in nursing jobs.",
        direction: "down",
      },
    ],
    "customer-service-representatives": [
      {
        text: "Maine lost about 36% of these jobs from May 2019 to May 2024.",
        direction: "down",
      },
      {
        text: "Two forecasters see the state’s projected 11.5% drop through 2034 as too optimistic.",
        direction: "down",
      },
      {
        text: "One forecaster sees much of Maine’s earlier decline as a one-time drop.",
        direction: "up",
      },
      {
        text: "Some companies attract customers by offering service from people in the United States.",
        direction: "up",
      },
    ],
  },
  "new-york": {
    "young-worker-hires": [
      {
        text: "One forecaster cautions that home care payroll transfers may have inflated 2025 hiring.",
        direction: "uncertain",
      },
      {
        text: "Stable hiring in 2025 was 13% below its 2022 peak.",
        direction: "down",
      },
      {
        text: "One forecaster expects AI to reduce hiring for entry-level jobs.",
        direction: "down",
      },
      {
        text: "Hiring has varied more in New York than in Maine or Vermont.",
        direction: "uncertain",
      },
    ],
    "nonfarm-employment": [
      {
        text: "Growth in some industries could offset job losses elsewhere.",
        direction: "up",
      },
      {
        text: "New York’s flat population could limit job growth.",
        direction: "down",
      },
      {
        text: "One model rates New York jobs as more exposed to AI than jobs nationwide.",
        direction: "down",
      },
      {
        text: "One forecaster expects New York to weather national recessions better than other states.",
        direction: "up",
      },
      {
        text: "Another expects finance-led downturns to hit New York a little harder than the US.",
        direction: "down",
      },
    ],
    "office-admin-employment": [
      {
        text: "Office support jobs fell 15% from May 2019 to May 2025, versus 9% nationally.",
        direction: "down",
      },
      {
        text: "Automating routine office work could leave employers needing fewer clerks.",
        direction: "down",
      },
      {
        text: "One forecaster expects stronger statewide job growth to cushion office job losses.",
        direction: "up",
      },
      {
        text: "Another expects medical secretary jobs to fall after a sharp rise in 2025.",
        direction: "down",
      },
    ],
    "unemployment-insurance-weeks": [
      {
        text: "New York’s concentration of financial firms makes it vulnerable to economic shocks.",
        direction: "up",
      },
      {
        text: "One forecaster expects a relatively high share of unemployed workers to claim benefits.",
        direction: "up",
      },
      {
        text: "First-time job seekers usually lack the work history to qualify for benefits.",
        direction: "down",
      },
      {
        text: "How many workers still receive benefits in 2029 depends on when layoffs occur.",
        direction: "uncertain",
      },
    ],
    "finance-insurance-employment": [
      {
        text: "Finance and insurance jobs grew about 0.8% annually from 2010 to 2025.",
        direction: "up",
      },
      {
        text: "Employers added jobs every year from 2022 through 2025.",
        direction: "up",
      },
      {
        text: "AI can take over some market analysis and investment decisions.",
        direction: "down",
      },
      {
        text: "Two forecasters expect growth and two expect declines of roughly 1% and 12%.",
        direction: "uncertain",
      },
    ],
  },
  massachusetts: {
    "young-worker-hires": [
      {
        text: "Hiring fell 22% from 2022 to 2025, the largest decline among these states.",
        direction: "down",
      },
      {
        text: "One forecaster cites a national report of slower turnover among early- and mid-career workers.",
        direction: "down",
      },
      {
        text: "One forecaster expects AI to reduce hiring for entry-level jobs.",
        direction: "down",
      },
      {
        text: "Another expects little effect on overall hiring by 2027.",
        direction: "up",
      },
    ],
    "nonfarm-employment": [
      {
        text: "One forecaster sees more potential for automation in Massachusetts than nationally.",
        direction: "down",
      },
      {
        text: "Population growth could help employers fill more jobs.",
        direction: "up",
      },
      {
        text: "Payroll growth lagged the national rate from 2023 to 2025.",
        direction: "down",
      },
      {
        text: "A recession could hit Massachusetts slightly harder than the country overall.",
        direction: "uncertain",
      },
    ],
    "office-admin-employment": [
      {
        text: "Office support jobs fell 19% from May 2019 to May 2025, versus 9% nationally.",
        direction: "down",
      },
      {
        text: "Automating routine office work could leave employers needing fewer clerks.",
        direction: "down",
      },
      {
        text: "One forecaster expects weak overall employment to limit demand for office staff.",
        direction: "down",
      },
      {
        text: "Another thinks public pressure could persuade employers to retain office staff.",
        direction: "up",
      },
    ],
    "unemployment-insurance-weeks": [
      {
        text: "One forecaster expects a relatively high share of unemployed workers to claim benefits.",
        direction: "up",
      },
      {
        text: "Automation could lead to layoffs in professional and technical services.",
        direction: "up",
      },
      {
        text: "First-time job seekers usually lack the work history to qualify for benefits.",
        direction: "down",
      },
      {
        text: "How many workers still receive benefits in 2029 depends on when layoffs occur.",
        direction: "uncertain",
      },
    ],
    "community-college-enrollment": [
      {
        text: "Free tuition reversed years of falling enrollment.",
        direction: "up",
      },
      {
        text: "Enrollment growth slowed from 14% in fall 2024 to 11% in fall 2025.",
        direction: "down",
      },
      {
        text: "One forecaster expects the initial boost from free tuition to fade.",
        direction: "down",
      },
      {
        text: "The college-age population is shrinking.",
        direction: "down",
      },
      {
        text: "One forecaster thinks adults facing job losses may return to college.",
        direction: "up",
      },
    ],
    "business-ai-use": [
      {
        text: "Massachusetts has run slightly above the national rate.",
        direction: "up",
      },
      {
        text: "One forecaster expects most businesses using AI to keep using it.",
        direction: "up",
      },
      {
        text: "Some small businesses may see little reason to change how they work.",
        direction: "down",
      },
      {
        text: "Massachusetts results vary considerably from one survey to the next.",
        direction: "uncertain",
      },
    ],
  },
  virginia: {
    "young-worker-hires": [
      {
        text: "Stable hiring in Virginia fell 16% from 2022 to 2025.",
        direction: "down",
      },
      {
        text: "One forecaster expects AI to reduce hiring for entry-level jobs.",
        direction: "down",
      },
      {
        text: "One forecaster cites a national report of slower turnover among early- and mid-career workers.",
        direction: "down",
      },
      {
        text: "A national survey suggests employers plan to hire more new graduates in 2027.",
        direction: "up",
      },
    ],
    "nonfarm-employment": [
      {
        text: "Virginia has the highest share of federal jobs among these six states.",
        direction: "down",
      },
      {
        text: "One forecaster sees Virginia’s workforce as particularly exposed to automation.",
        direction: "down",
      },
      {
        text: "Population growth could help employers fill more jobs.",
        direction: "up",
      },
      {
        text: "One model ties Virginia’s job growth closely to national economic swings.",
        direction: "uncertain",
      },
    ],
    "office-admin-employment": [
      {
        text: "Virginia lost 12% of office support jobs between May 2019 and May 2025.",
        direction: "down",
      },
      {
        text: "Federal staffing cuts could eliminate more office jobs in Virginia.",
        direction: "down",
      },
      {
        text: "Automating routine office work could leave employers needing fewer clerks.",
        direction: "down",
      },
      {
        text: "Virginia’s office jobs have weathered past downturns better than office jobs nationally.",
        direction: "up",
      },
    ],
    "unemployment-insurance-weeks": [
      {
        text: "One forecaster thinks dependence on federal contracts makes Virginia vulnerable to layoffs.",
        direction: "up",
      },
      {
        text: "One forecast assumes relatively few unemployed Virginians will apply for benefits.",
        direction: "down",
      },
      {
        text: "First-time job seekers usually lack the work history to qualify for benefits.",
        direction: "down",
      },
      {
        text: "How many workers still receive benefits in 2029 depends on when layoffs occur.",
        direction: "uncertain",
      },
    ],
    "federal-employment": [
      {
        text: "Federal employment held near 170,000 from January through October 2026, versus 187,100 in 2025.",
        direction: "down",
      },
      {
        text: "One forecaster expects further cuts to be harder after the 2025 staffing reductions.",
        direction: "up",
      },
      {
        text: "Agencies may refill some positions they eliminated.",
        direction: "up",
      },
      {
        text: "Hiring restrictions could leave vacancies open through 2027.",
        direction: "down",
      },
    ],
    "information-security-analysts": [
      {
        text: "The national projection implies about 10% growth over five years.",
        direction: "up",
      },
      {
        text: "Job growth in Virginia slowed sharply between 2023 and 2025.",
        direction: "down",
      },
      {
        text: "Wider use of AI may create more security work.",
        direction: "up",
      },
      {
        text: "AI could help each analyst handle more work, limiting hiring.",
        direction: "down",
      },
    ],
  },
  minnesota: {
    "young-worker-hires": [
      {
        text: "Stable hiring in Minnesota fell 18% from 2022 to 2025.",
        direction: "down",
      },
      {
        text: "One forecaster expects AI to reduce hiring for entry-level jobs.",
        direction: "down",
      },
      {
        text: "Hiring outside health care picked up in the six months through March 2026.",
        direction: "up",
      },
      {
        text: "Another forecaster expects AI to have little effect on overall hiring by 2027.",
        direction: "up",
      },
    ],
    "nonfarm-employment": [
      {
        text: "Federal cuts affect relatively few Minnesota payroll jobs directly.",
        direction: "up",
      },
      {
        text: "One forecaster expects Minnesota’s job growth to lag national growth through 2030.",
        direction: "down",
      },
      {
        text: "One model ties Minnesota’s job growth closely to national economic swings.",
        direction: "uncertain",
      },
      {
        text: "Minnesota’s payrolls have held up better than national payrolls in past downturns.",
        direction: "up",
      },
    ],
    "office-admin-employment": [
      {
        text: "Minnesota lost 10% of office support jobs between May 2019 and May 2025.",
        direction: "down",
      },
      {
        text: "Automating routine office work could leave employers needing fewer clerks.",
        direction: "down",
      },
      {
        text: "One forecaster expects overall job growth to cushion losses in office support.",
        direction: "up",
      },
      {
        text: "Minnesota’s office jobs have weathered past downturns better than office jobs nationally.",
        direction: "up",
      },
    ],
    "unemployment-insurance-weeks": [
      {
        text: "A recession could trigger layoffs across Minnesota industries.",
        direction: "up",
      },
      {
        text: "One forecaster expects a relatively high share of unemployed workers to claim benefits.",
        direction: "up",
      },
      {
        text: "First-time job seekers usually lack the work history to qualify for benefits.",
        direction: "down",
      },
      {
        text: "One model puts relatively few Minnesota workers at high risk of automation.",
        direction: "down",
      },
    ],
  },
  vermont: {
    "young-worker-hires": [
      {
        text: "Stable hiring in Vermont fell about 17.5% from 2022 to 2025.",
        direction: "down",
      },
      {
        text: "Hiring fell three years running, though each decline was smaller.",
        direction: "down",
      },
      {
        text: "One forecaster expects AI to reduce hiring for entry-level jobs.",
        direction: "down",
      },
      {
        text: "Another expects little effect on overall hiring by 2027.",
        direction: "up",
      },
    ],
    "nonfarm-employment": [
      {
        text: "Vermont’s shrinking working-age population limits job growth.",
        direction: "down",
      },
      {
        text: "Vermont’s mix of industries could limit job losses from automation.",
        direction: "up",
      },
      {
        text: "Vermont’s payrolls have held up better than national payrolls during past recessions.",
        direction: "up",
      },
      {
        text: "A recession could still cut jobs across many industries.",
        direction: "uncertain",
      },
    ],
    "office-admin-employment": [
      {
        text: "Vermont lost 16% of office support jobs between May 2019 and May 2025.",
        direction: "down",
      },
      {
        text: "One forecaster expects Vermont’s limited supply of workers to hold down office jobs.",
        direction: "down",
      },
      {
        text: "Automating routine office work could leave employers needing fewer clerks.",
        direction: "down",
      },
      {
        text: "One forecaster expects fewer automation losses because Vermont relies less on call centers.",
        direction: "up",
      },
    ],
    "unemployment-insurance-weeks": [
      {
        text: "One forecaster expects slow labor force growth to limit increases in weeks paid.",
        direction: "down",
      },
      {
        text: "Fewer visitors from other states could lead to layoffs in tourism.",
        direction: "up",
      },
      {
        text: "One forecaster thinks Vermont’s relatively high weekly benefits encourage eligible workers to apply.",
        direction: "up",
      },
      {
        text: "How many workers still receive benefits in 2029 depends on when layoffs occur.",
        direction: "uncertain",
      },
    ],
  },
};
