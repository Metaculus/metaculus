# Rounding and number display

How Metaculus, Radiant and Autocast round and format the numbers people see: probabilities, quantities, dates, changes, scores and counts. It does three jobs:

1. It records what each platform does today.
2. It proposes one rule set that all three can converge on.
3. It lists the places where a platform disagrees with itself.

**Status:** draft. Every shared rule is marked **Proposed** until someone from each team agrees to it.

**Last surveyed:** 2026-12-14, against these commits:

| Repo | Commit |
|---|---|
| `metaculus/metaculus` | `7694fd2` |
| `metaculus/radiant` | `075b78f` |
| `metaculus/autocast-app` | `ca17bc6` |

## Keeping this doc current

- **Change the formatting, update this doc.** When a change alters a number people see on any of the three platforms, update that platform's entry here in the same change, or in a follow-up PR to this repo that links the change.
- **Cite functions, not line numbers.** Point to a file and a function name. Line numbers go stale within weeks.
- **Mark the status of each rule.** A shared rule is **Proposed** or **Agreed**. A rule that only one product needs is **Platform-specific**, with the reason.
- **Update the date when you re-survey.** Change "Last surveyed" above and add a row to the [changelog](#changelog).

## Principles

These eight principles come from all three codebases. Each rule below is one of them applied to one kind of value.

1. **Show the digits the number supports, and no more.** That support comes from one of four places:
   - how finely people can enter the value (Metaculus forecasts move in 0.1% steps);
   - the forecast's own uncertainty (Autocast rounds a median by the width of its 80% interval);
   - sampling error (Radiant rounds a simulated mean to its standard error);
   - what the author typed (Radiant keeps a typed value exactly as typed).
2. **Never show a false certainty or a false zero.**
   - A probability strictly between 0 and 1 never reads "0%" or "100%".
   - A non-zero amount never reads "0".
   - A bar or region the reader can see never reads "0%".
3. **One value, one rendering.** On a given platform, a value reads the same on the card, in the email and in agent text. The exception: hovering or scrubbing a chart may deliberately show more digits.
4. **Derive from what is displayed.** Compute a change or a gap from the rounded figures on screen, so a reader can check the arithmetic (Autocast).
5. **Values shown together use one precision, and they stay distinct.** This covers a column, a quartile triple and the ticks of one axis. Raise the precision until no two different values look the same. Keep trailing zeros only when another value in the set needs the decimal (Radiant).
6. **Machines get full precision, prose gets rounded.** Structured API and MCP fields carry raw values and ISO dates. Text written for people or agents follows this doc.
7. **A bound is not an estimate.** A value off the scale reads "<" or ">" when the bound is open, and "≤" or "≥" when it is closed. Never invent a number for a tail. Never print a range bound as if it were a median (Autocast's pinned guard).
8. **Each rule lives in one tested module per platform.** A copy in another language, or in another service, gets a test that fails when the two differ.

## At a glance

| Value | Proposed shared rule | Metaculus today | Radiant today | Autocast today |
|---|---|---|---|---|
| Binary probability, aggregate | Precision depends on the source (§1). Strip a trailing ".0". | 1 decimal on most surfaces, a whole percent on some | Typed values exactly as typed. Derived values at most 2 decimals, limited by standard error. | Whole percent |
| Probability near 0 or 1 | "<1%" and ">99%" at whole-percent precision; "<0.1%" and ">99.9%" at one decimal | Not handled, except in the Global Health Monitor | "<100%" for derived values; "<1%" and ">99%" for chart shares | Clamped in sentences only |
| Multiple-choice option | 1 decimal, trailing ".0" stripped | 1 decimal | Whole percent (Metaculus imports) | 1 decimal, trailing ".0" stripped |
| Numeric value | 3 significant figures. An aggregate with an interval may round to that interval. | 3 significant figures | 3 significant figures; sampled values rounded to standard error | Digits set by the 80% interval |
| Compact suffix | Open: `k` or `K` (§4) | `k`, from 10,000 (values) or 1,000 (counts) | `K`, from 1,000 | `K` on cards; none in MCP or email |
| Range | `A–B` with an en dash, coverage labelled | `(q1 - q3)` with a hyphen | Spaced hyphen for imports, en dash elsewhere | `10–90: A to B` |
| Date value | Precision by span, UTC, labelled | Precision by span, local time; resolutions in UTC | UTC for formulas, local time for imports | UTC, "Mar 12, 2028" |
| Probability change | Percentage points, from the displayed values, minus sign U+2212 | `+3.2 pp` on the web, `5.23% points` in email | Relative %, e.g. "+12.5%" (drafts) | "up 6 points", "+3 pts" |
| Count | 2 significant figures from 1,000 | 2 significant figures from 1,000 | – | Leaves out counts that mislead |
| Agent text | Raw structured values; prose rounded with the rules above | API returns raw values | Raw values; prompts show fractions | Rounded prose, raw PMF |

## 1. Binary probabilities

### Proposed

- **Precision depends on where the number came from:**
  - **Forecasts people enter at 0.1% granularity, and aggregates of them** (Metaculus CP, user forecasts): 1 decimal, trailing ".0" stripped. `12%`, `12.3%`.
  - **Aggregates with no meaningful sub-percent signal** (Autocast's AI ensemble, and Metaculus CP on compact secondary surfaces): a whole percent.
  - **Values a person typed** (Radiant): exactly as typed.
  - **Computed or simulated values** (Radiant): at most 2 decimals, never finer than the standard error, and marked "≈" when rounding changed the value.
- **Extremes.** Apply this after rounding.
  - At whole-percent precision, a value in (0, 0.5%) reads `<1%` and a value in [99.5%, 100%) reads `>99%`.
  - At 1 decimal, a value in (0, 0.05%) reads `<0.1%` and a value in [99.95%, 100%) reads `>99.9%`.
  - Only an exact 0 or 1 reads `0%` or `100%`, as after a resolution or for a mass pinned at a closed bound.
- **Values shown together share precision.** In a column, every value gets the same number of decimals, so `12.0%` may sit beside `7.5%`. A value standing alone strips the ".0".
- **Hue for roughly how likely, an ink number for exactly how likely.** A probability figure is never coloured by the brand palette. This is the Autocast and Radiant design-system rule; Metaculus's gauge colours carry the bands.
- **Open question:** should a probability written for people come with words for how far it is from even, as Autocast does? See [open questions](#open-questions).

### Metaculus today

**Input**
- Forecasts are limited to [0.1%, 99.9%], in both the frontend (`BINARY_FORECAST_PRECISION`, `forecast_maker/binary_slider.tsx`) and the backend (`questions/serializers/common.py`).
- The reason is scoring: extreme forecasts make scores unboundedly bad (scores FAQ).
- Dragging the slider moves in steps of 1%; the arrow keys move in steps of 0.1%.
- A typed value is rounded to 1 decimal, and a comma is accepted as the decimal separator (`forecast_text_input.tsx`, `sliders/slider.tsx`).
- The value is submitted as `round(v/100, 3)`.

**Display**
- **The main helper** is `getForecastPctDisplayValue` in `utils/formatters/prediction.ts`, which computes `Number((v*100).toFixed(1))`: `12%`, `12.3%`.
  - It has no clamp. None is needed while the value comes from a bounded forecast or CP.
- **Surfaces that show 1 decimal:** the slider's "Community" bubble, the card gauge, "x% chance" text, comment-included forecasts.
- **Surfaces that show a whole percent:**
  - the resolved message ("community gave this X% chance");
  - the conditional tile;
  - the key-factor tile;
  - onboarding;
  - the similar-questions email block.

  A CP of 0.1%–0.4% therefore reads "0%" on these surfaces, and 99.6%–99.9% reads "100%".
- **Surfaces that use `toFixed(1)` and keep ".0"** (`12.0%`): the chart fan tooltip and the out-of-bounds cells in the continuous table.
- **The only surfaces with an explicit extremes rule:**
  - `formatProbability` in `app/(main)/global-health-monitor/helpers/format.ts`: `<0.1%` and `>99.9%`, 1 decimal outside the 1%–99% band, a whole percent inside it.
  - The histogram share in `components/charts/histogram.tsx`: `<0.1%`, with the comment "never read '0%' for a non-empty bin".

### Radiant today

- **Typed probabilities** are shown exactly, with the decimal point moved in the string, not by multiplying (`formatProbability`, `canvas/forecasting/probability-percent.ts`).
  - Examples: `0.505 → 50.5%`, `0.0004 → 0.04%`.
  - A compact card form keeps up to 6 decimals and adds "≈" when it trims. The exact value goes in a tooltip.
  - It never shows "100%" for a value below 1.
- **Derived probabilities** (`formatDerivedProbability`):
  - First the value is cleaned to 12 significant figures to remove float dust.
  - Then it keeps at most 2 decimals at or above 1%, and 2 significant figures below 1%. The run's standard error can lower that cap further.
  - It adds "≈" only when rounding changed the value. A value below 1 that would round to 100 reads `<100%`.
  - There is no matching guard at the low end: tiny values fall back to scientific notation (`≈3.3e-8%`).
- **Chart shares** (`histogram-model.ts`): a whole percent, `<1%` and `>99%` unless the share is exactly 0 or 1.
- **Input:** text is parsed as a plain decimal from 0 to 100 (`parseProbabilityPercent`). The slider steps 0.1%. The Probability view saves at 0.01%.
- **Imported Metaculus CP** uses `Math.round(p*100)` (`packages/collab/src/metaculus-question-projection.ts`), so it can show 0% or 100%.

### Autocast today

- **Headline:** `binaryYes` computes `Math.round(pmf[1]*100)` (`frontend/src/api/probability.ts`). The gauge, question list, email and MCP text use it with no clamp, so they can show 0% or 100%.
- **Sentences** clamp to `<1` and `>99` (`chanceText`, `frontend/src/lib/readout.ts`).
- **Forecaster tiles** clamp only at the low end, to `<1`.
- **Words for the figure.** Every figure written for people is paired with one of seven phrases (`binaryShape`, `frontend/src/widget/shape.ts`; copied into `backend/src/core/mail/templates.ts`):

  | Probability | Phrase |
  |---|---|
  | Under 5% | as close to ruled out as this gets |
  | Under 20% | leaning no, fairly confident |
  | Under 40% | leaning no, far from sure |
  | 40% to 60% | close to even, no lean either way |
  | Up to 80% | leaning yes, far from sure |
  | Up to 95% | leaning yes, fairly confident |
  | Above 95% | as close to settled as this gets |

- **Gauge colour** comes from 8 bands. The figure itself is always ink (`docs/design-system/design.md`).

## 2. Multiple choice

### Proposed

- **One decimal, trailing ".0" stripped.** `24%`, `24.1%`. Whole percents make option sets add up to 101%.
- **Don't renormalise the display.** If the rounded options add up to 99.9% or 100.1%, leave them. The underlying distribution sums to 1, and nudging one option to fix the total would break principle 3.
- **When options are folded into a group,** the group's figure is the sum of the unrounded values, rounded once.

### Metaculus today

**Input**
- Each option is limited to [0.1%, 99.9%] (`forecast_maker_multiple_choice.tsx`).
- Totals are computed in tenths of a percent to avoid float error. Submission is allowed only when the total is exactly 100.0.
- **"Rescale"** sets each option to `max(round(100·f/sum, 1), 0.1)` and adds the leftover to the largest option.
- The backend checks each option is in [0.001, 0.999] and that the sum `np.isclose` 1.

**Display**
- **CP aggregation** subtracts 0.001, renormalises, and squeezes every option into [0.1%, 99.9%] (`utils/the_math/aggregations.py`).
- **CP display** shows 1 decimal per option and is not renormalised, so the visible values may add up to 99.9% or 100.1%.
- **Options beyond the visible four** (five are shown when there are exactly five) are summed into "Others (n)" (`utils/questions/choices.ts`).

### Radiant today

Imported Metaculus multiple-choice options use `Math.round(p*100)`, a whole percent (`metaculus-question-node.tsx`). That disagrees with Metaculus itself.

### Autocast today

- `optionPct` rounds to `Math.round(p*1000)/10`, giving 1 decimal only when one exists (`frontend/src/api/probability.ts`). Its comment gives the 101% total as the reason.
- Every option is listed, ranked. None is folded into "N more".
- The design system's claims policy still says "Probabilities round to whole percents" (`docs/design-system/design.md`). That line predates `optionPct` and was not updated.

## 3. Numeric and discrete values

### Proposed

- **Default: 3 significant figures,** trailing zeros stripped.
- **An aggregate with a known interval** (p10–p90, or q1–q3) may instead round each of its numbers to one digit below the interval's width. This is Autocast's rule:
  - `step = min(10^⌊log10(p90−p10)⌋ / 10, max(10^⌊log10|x|⌋ / 10, 1))`
  - A median between 6 and 11 billion reads `9.3B`, not `9.27B`.
  - Whether Metaculus CP adopts it is an [open question](#open-questions).
- **Simulated values** round no finer than their standard error, `sd/√n` (Radiant).
- **Discrete questions** snap to a real outcome. A median never reads as a value the question cannot resolve to.
- **Values shown together** (a quartile triple, a table column, axis ticks) share one precision and stay distinct (principle 5).
- **Hover and cursor readouts** may show more digits. They should round to "a value a person would name": a 1-2-5 step on linear axes, 2 significant figures on log axes (Radiant).

### Metaculus today

**Formatter**
- `abbreviatedNumber` in `utils/formatters/number.ts` uses 3 significant figures and strips trailing zeros.
- **Snap-to-zero:** if a question's range crosses zero and |v| is less than range/1000, it shows `0`. This removes float dust, so it does not break principle 2.

**Precision by surface**

| Surface | Precision |
|---|---|
| Cards, CP chips, axis ticks | 3 significant figures |
| Quartile table | 4 significant figures |
| Input-chart hover | 5 significant figures |
| Chart cursor | 6 significant figures |
| Resolutions | 10 significant figures |

- **Axis ticks** prefer steps of 1, 2, 2.5 and 5 (`utils/charts/axis.ts`).
- **Discrete questions** snap to bucket centres (`getPredictionDisplayValue`). `consumer_continuous_tile.tsx` doesn't pass `discreteValueOptions`, so the snap doesn't happen there.

**Server**
- The CDF is rounded to 10 decimals.
- Each step of the PMF must be at least `0.01/count`.
- An open bound needs at least 0.1% of the mass outside it (`questions/serializers/common.py`). The reasons are in `docs/openapi.yml`.

### Radiant today

- **Compact form** (`forecasting-preview.ts`): 3 significant figures with `K`/`M`/`B`/`T`, carrying into the next suffix (`999,999 → 1M`).
  - Scientific notation below 1e-3 or from 1e18 up (`6.10e+47`).
- **Sampled values** round to their standard error with 10,000 iterations (`formatForecastSummaryValue`): `(2.5312, sd 30) → 2.5`.
  - Unlike probabilities, these get no "≈".
- **Values shown together** (`formatPeerValues`) start at 3 significant figures and add digits until they are distinct: `736, 850, 1.20K, 2.90K, 3.31K`.
- **An analytically known mean** (for example `chance(p)`) is shown instead of the sampled mean (`packages/forecasting/src/stated-mean.ts`).
- **Hover readouts** round to a 1-2-5 step on linear axes, 2 significant figures on log axes, and a whole day on date axes (`histogram-model.ts`).
- **Imported Metaculus values** use a separate `formatNumber`: a whole number at |v| ≥ 100, otherwise at most 2 decimals. So `0.0012` reads `0`.

### Autocast today

- `roundingFor` in `lib/precision.ts` implements the interval rule. It is byte-identical in `frontend/src/lib` and `backend/src/core`, and a test fails if the two differ.
  - It is tested on `6.0e9 / 9,273,586,322 / 11.0e9 → 6e9 / 9.3e9 / 11e9`.
  - Discrete questions, and forecasts with no interval, are left unrounded.
- **Web** (`formatNumber`, `readout.ts`): at most 2 decimals, en-US digit grouping.
- **MCP and email text** (`backend/src/core/aggregateLine.ts`): a whole number at ≥ 100, otherwise 2 decimals, with no digit grouping. Example: `median 8500 users (10–90: 190 users to 390000 users)`.
- **Each forecaster's numbers in MCP text** are printed raw (`String(v)`, `backend/src/mcp/server.ts`).
- **The pinned guard:** a median within 1e-4 of a range bound is not printed as an estimate. The page says "N% chance the answer lands above X" instead. It came from an evaluation where 7 of 9 forecasters returned 80.0, and the page read "between 80 and 80".

## 4. Compact notation, units and signs

### Proposed

- **Suffixes:**
  - The case of the thousands suffix is open: Metaculus uses `k`; Radiant and Autocast use `K`. The case for `K`: it matches `M`, `B` and `T`, and Radiant's formula language parses it back, so displayed text can be typed in again.
  - Values start abbreviating at 10,000. Below that they show in full with digit grouping (`1,234`).
  - Counts start at 1,000.
- **Very large and very small numbers:**
  - For people, use `×10ⁿ` notation from 1e15 up and below 1e-3: `1.2×10¹⁵`.
  - In text an agent or a person might type back in, use e-notation.
- **Units:**
  - `%` attaches directly to the number.
  - Any other unit follows after a space: `5 kg`.
  - A currency symbol goes before the number, but only when the unit is a structured currency such as `$`, never inferred from a title: `$1.2M`. A negative amount keeps the sign outside the symbol: `−$4,200`.
  - A unit longer than 3 characters appears only on the first and last axis tick (Metaculus).
- **Signs:** use the true minus sign `−` (U+2212) on display. Use `+` only for a positive change or score, and no sign once a value rounds to zero.

### Today

| Rule | Metaculus | Radiant | Autocast |
|---|---|---|---|
| Thousands suffix | `k` from 10,000 for values, from 1,000 for counts | `K` from 1,000 | `K` on the card and OG image; none in MCP or email |
| 1,234 | `1234`, ungrouped | `1.23K` | `1,234` on the web; `1.2K` on the card |
| Very large | `×10ⁿ` from 1e15 | `6.10e+47` from 1e18 | – |
| Currency | No currency case: `formatValueUnit` gives `5 $` | `$` only for the structured unit; full digits below $1M, `$1.77T` above | `Intl` USD on the web; `$` prefix on cards |
| Minus sign | `-` | `-` | `−` in changes |

**The Python and TypeScript formatters have drifted.** `utils/formatters.py::abbreviated_number` says it is a "copy of number_formatters.ts and should be kept in sync", but:
- it starts `k` at 1,000 (`1.23k`), where the frontend shows `1234`;
- from 1e12 it uses scientific notation, where the frontend uses `T`.

## 5. Ranges, intervals and bounds

### Proposed

- **Write a range with an en dash,** unspaced between bare numbers (`980–1,610`) and spaced when either end carries a unit or words (`Mar 2027 – Jun 2028`).
- **Label which interval it is.** Metaculus shows the 50% interval (q1–q3). Autocast shows the 80% (p10–p90). Radiant draws 90% and 50%. Unlabelled, these read as the same thing.
- **Off-scale values:** `<` or `>` for an open bound, `≤` or `≥` for a closed one. The long forms are "less than" and "more than". Never invent a value for a tail; give the probability of the tail instead.
- **Mass outside the bounds** follows the probability rules in §1. Show it once it reaches 1%, or when a visible region needs a label.

### Today

**Metaculus**
- `getPredictionDisplayValue` writes `"median\n(q1 - q3)"`, with a spaced hyphen. The card leaves the unit off the range.
- Off-scale values read `<` or `>` whether the bound is open or closed.
- Hover labels are `< x` and `= x` on the PDF, and `≤ x` on the CDF.

**Radiant**
- The whisker is P5–P95 and the box is P25–P75. The text reads "Half of results between … ; 90% between …".
- Imported Metaculus ranges use a spaced hyphen, against its own `design.md`.

**Autocast**
- The page says "80% chance the answer lands between A and B".
- Bound symbols depend on whether the bound is open or closed (`readout.ts`).
- Tail notes appear only from 1% up.
- Distribution axis labels never read "0%". A tiny mass reads `<0.1%`.

## 6. Dates and times

### Proposed

- **Precision follows the span.** Adopt Metaculus's ladder for date values:

  | Relevant span | Format |
  |---|---|
  | Under 1 week | date + time |
  | Under 5 years | day |
  | Under 50 years | month |
  | Otherwise | year |

  Values shown together may drop a year they all share (Radiant: `Mar 2`, `Jun 1`).
- **Time zone:**
  - Forecast values, community predictions and resolutions of date questions are shown in UTC, labelled, so a forecast and its resolution can never disagree by a day.
  - Activity timestamps ("last updated", run times) are shown in the viewer's local time.
- **Order of day and month is open:** Metaculus writes `12 Mar 2028`; Radiant and Autocast write `Mar 12, 2028`.
- **Machine and agent text** uses ISO `yyyy-mm-dd`.
- **Relative times** ("in 3 months") always come with the absolute date (Autocast). Metaculus switches from relative to absolute after 7 days.
- **Durations use one ladder:** days below 60 days, months below 24 months, years beyond that, with at most 1 decimal (Radiant). Values shown together use one unit chosen from the middle value.

### Today

**Metaculus**
- `getQuestionDateFormatString` (`prediction.ts`) implements the ladder above.
- Forecast and CP values are formatted with date-fns `format`, which uses browser-local time.
- Resolutions use `formatInTimeZone(..., "UTC")` plus a " UTC" suffix. Quantile inputs use UTC. Emails use UTC `%Y-%m-%d`.
- Movement durations use a different ladder: days up to 21, weeks up to 120 days, months up to 730 days, then years (`cp_movement.tsx`).
- The CP-change email writes durations as "N years, M days" or "<1 day".

**Radiant**
- Formula dates are days since 1970 with no time zone, shown in UTC (`packages/forecasting/src/math/calendar.ts`).
- Imported Metaculus dates use local time. They also use a seconds-or-milliseconds cutoff of 1e10 in two files and 1e12 in a third.

**Autocast**
- Dates are shown in UTC everywhere (`frontend/src/lib/dates.ts`).
- The card shows month and year only when the axis spans more than 18 months.

## 7. Changes and movement

### Proposed

- **Write a probability change in percentage points.** Use the unit "pp" or "points", never "%".
- **Compute the change from the displayed values,** at the precision they are displayed at, so `41% → 47%` reads `+6 pp`.
- **A change that rounds to zero** reads "unchanged" or `±0`, or is hidden. It is never `+0.0`.
- **Numeric changes** carry the question's unit. Date changes use the duration ladder from §6.
- **Words beat arrows in text** ("up 6 points"). Arrows are fine in dense UI.

### Today

**Metaculus**
- **On the web** (`components/cp_movement.tsx`), the binary and multiple-choice change is `round(Δ·100, 1)` followed by " pp".
  - It is hidden when the Jeffreys divergence is below 0.01.
  - The window is 1 hour, 24 hours or 7 days, depending on the question's age (`questions/utils.py`).
- **Numeric changes** are `abbreviatedNumber(round(Δ, 1))` plus the unit.
  - When `question.unit` is null, the code puts the question type where the unit goes, with no space: `5numeric`.
- **In the CP-change email** (`notifications/services.py::format_value`, `post_cp_change.mjml`):
  - Probabilities have 2 decimals, where the web shows 1.
  - The template appends "points" to a value that already ends in "%", giving "by 5.23% points".
- **Email triggers** use Jeffreys divergence thresholds:
  - 0.05 for a small change, 0.25 for medium (the default), 0.6 for large;
  - 0.1 when a user is auto-subscribed after forecasting.

**Radiant**
- A draft's mean is compared with the saved mean as a relative percentage, with 1 decimal and a sign: "Previously 1.2K · +12.5%".
- This is skipped for dates and when the saved mean is 0.

**Autocast**
- Changes read "up 6 points", "down 1 point" or "unchanged", or in short form `+3 pts`, `−6 pts` or `±0` (`readout.ts`).
- The change is computed from whole percents that were already rounded. Binary questions only.

## 8. Scores, leaderboards and counts

### Proposed

- **One precision per score type,** the same on every surface that shows it.
- **Sign:** `+` above zero and `−` below it, after rounding. A score that rounds to zero carries no sign.
- **Counts** of forecasters and comments: 2 significant figures from 1,000 (`1.2k`, `16k`).
- **Only state counts that count what they say.** Autocast drops the "sources found" count because it counts raw URLs, which would overstate the number of sources.

### Metaculus today

| Surface | Rule |
|---|---|
| Question score card | 1 decimal; `+` when ≥ 0, so a score that rounds to zero shows `+0.0` or `-0.0` |
| Group score cell | 1 decimal; `+` only when > 0 |
| Global leaderboard | Baseline 0 decimals, peer 1, others 2; coverage 1 decimal; thousands grouped with U+202F |
| Project leaderboard | 3 decimals. Peer tournaments use `formatCompact` (1 decimal below 10, otherwise whole). Prizes are a whole number of dollars, shown only from $10. |
| Track record | Average 2 decimals; scatter plot 3 decimals |
| Resolution email | Peer, baseline and coverage to 1 decimal |
| Forecaster and comment counts | `abbreviatedNumber(n, 2, …, 3)`: `999`, `1.2k`, `16k` |

Medal cut-offs: gold goes to the top max(⌈1%⌉, 1), silver to the top max(⌈2%⌉, 2), bronze to the top max(⌈5%⌉, 3) (`scoring/utils.py`).

## 9. Money and durations of work

Only Radiant and Autocast show money and elapsed work time.

### Proposed

- **Money has 0 or 2 decimals, never 1:** `$8`, `$8.00`, `$42.50`.
- **A balance still available is floored,** so it never says there is more than there is. Charges round half up to the cent.
- **A non-zero amount never reads `$0`.**
- **A usage percentage** reads 0% only when nothing has been used and 100% only when nothing is left. Otherwise it stays between 1% and 99% (Autocast).
- **Elapsed work** is stated as a fact (`2m 10s`). Never show an ETA or a progress percentage that hasn't been measured (Autocast).

### Today

**Radiant** (`packages/forecasting/src/format-money.ts`)
- Below $1M: full digits, with at most 2 decimals under $100: `$42.5`, `$999,999`. From $1M: 3 significant figures, `$1.77T`.
- Values shown together use `K` (`$4.91K`) where a single value would not (`$4,909`).

**Autocast**
- Web money is `Intl` USD, giving `$8.00` or `$8`.
- MCP `*_usd` fields have at most 2 decimals.
- MCP elapsed time reads `45s`, `2m 10s`, `1h 5m`, and the card says `42s in`.

## 10. Text for agents

### Proposed

- **Structured fields** (JSON, MCP structured content) carry full precision, with ISO dates alongside.
- **Prose in tool results** follows this doc: percentages, not fractions, and the same rounding as the web.
- **Agent instructions** tell the agent to give the forecast in the form the question asked for: a probability, a probability per option, or a median with a labelled range.
  - Never present it as certain.
  - Don't volunteer the agent's own estimate before the forecast, because it anchors the user (Autocast skill).
- **Simulations agents call** use a fixed seed, so asking twice gives the same numbers (Radiant).

### Today

**Metaculus**
- API serializers return raw values; the CDF is rounded to 10 decimals.

**Radiant**
- `simulate_forecast_model` and `try_formula` return raw doubles with seed 1 and 10,000 iterations.
- Prompt context (`formatNodeStats`) gives 4 significant figures and states probabilities as fractions (`prob=0.25`).
- The Metaculus CDF sent to agents is rounded to 5 decimals.
- The system prompt says only "Avoid unsupported precision".

**Autocast**
- MCP text uses whole percents for binary, 1 decimal for multiple choice, and the numeric rules in §3.
- `aggregate_pmf` is raw.
- The forecast chat prompt requires the seven phrases from §1 and forbids the agent from giving a probability of its own (`backend/src/forecastChat/prompt.ts`).

## Known gaps

These are places where a platform breaks a proposed rule or disagrees with itself. Fixing one means updating its section above.

| Platform | Gap | Where |
|---|---|---|
| Metaculus | Surfaces that show a whole percent read 0% or 100% for a CP at 0.1–0.4% or 99.6–99.9% | resolved message, `conditional_chart.tsx`, key-factor tile, onboarding, similar-questions email |
| Metaculus | `toFixed(1)` keeps ".0" where other surfaces strip it | chart fan tooltip, continuous table |
| Metaculus | The CP-change email uses 2 decimals and reads "% points" | `notifications/services.py::format_value`, `post_cp_change.mjml` |
| Metaculus | The Python formatter has drifted from the TypeScript one (`k` threshold, `T`) | `utils/formatters.py::abbreviated_number` |
| Metaculus | A numeric movement with a null unit renders as `5numeric` | `components/cp_movement.tsx` |
| Metaculus | Milliseconds passed where seconds are expected when picking a date format | `comment_feed/included_forecast.tsx` |
| Metaculus | Discrete medians are not snapped on the consumer tile | `consumer_continuous_tile.tsx` |
| Metaculus | A score that rounds to zero shows `+0.0` or `-0.0` | `question/score_card.tsx` |
| Metaculus | A date question's CP is in local time but its resolution is in UTC | `prediction.ts`, `resolution.ts` |
| Radiant | Imported Metaculus probabilities read 0% or 100%; multiple-choice options are whole percents | `metaculus-question-projection.ts`, `metaculus-question-node.tsx` |
| Radiant | Imported Metaculus `formatNumber` reads `0.0012` as `0` | same files |
| Radiant | Imported Metaculus dates use local time, and the seconds-or-milliseconds cutoff differs between files (1e10 vs 1e12) | `forecasting-preview.ts`, `forecasting-value-controls.tsx` |
| Radiant | The base-rate line uses `toFixed(1)` instead of the shared formatter | `base-rate-display.ts` |
| Radiant | "≈" appears on rounded probabilities but not on rounded numbers | `forecasting-preview.ts` |
| Radiant | Prompts state probabilities as fractions | `packages/forecasting/src/model-stats.ts` |
| Autocast | The headline, gauge, email and MCP can read 0% or 100% | `binaryYes`, `Gauge.tsx`, `scheduler/due.ts`, `aggregateLine.ts` |
| Autocast | The claims policy says whole percents; multiple choice uses 1 decimal | `docs/design-system/design.md` |
| Autocast | MCP and email numbers have no digit grouping; the card skips the interval rounding | `aggregateLine.ts`, `widget/format.ts` |
| Autocast | Each forecaster's numbers in MCP text are raw | `backend/src/mcp/server.ts` |
| Autocast | The seven phrases from §1 are missing from the MCP guidance, the skill and the markdown export; `binaryShape` is copied without a parity test | `mcp/copy.ts`, `skill/SKILL.md`, `mail/templates.ts` |

## Open questions

1. **Binary precision.** Should Metaculus CP keep 1 decimal and Autocast keep whole percents? The proposal says yes, on the grounds that precision follows the source (§1). The alternative is one precision everywhere.
2. **Thousands suffix.** `k` or `K`? Abbreviate values from 1,000 or from 10,000?
3. **Date order.** `12 Mar 2028` or `Mar 12, 2028`?
4. **Time zone of date values.** Should Metaculus move CP values for date questions to UTC, to match resolutions?
5. **Multiple-choice totals.** Leave rounded options adding up to 99.9% or 100.1%, as proposed, or normalise the display with largest remainder?
6. **Words for probabilities.** Should Metaculus and Radiant adopt Autocast's seven phrases in prose and agent text? Should the phrases be shared?
7. **Interval-based precision.** Should the Metaculus CP median and quartiles round by the width of the interval instead of a fixed 3 significant figures?
8. **Where the rules are enforced.** Should Radiant's and Autocast's Metaculus importers call shared Metaculus formatting? Today each has its own copy.

## Where the rules live

**Metaculus** (`front_end/src/` unless noted)
- `utils/formatters/number.ts`: `abbreviatedNumber`, scientific notation, grouping.
- `utils/formatters/prediction.ts`: `getForecastPctDisplayValue`, `getPredictionDisplayValue`, `getQuestionDateFormatString`.
- `utils/formatters/resolution.ts`, `utils/questions/units.ts`, `utils/charts/axis.ts`, `utils/forecasts/nudge.ts`.
- `components/cp_movement.tsx`.
- `app/(main)/global-health-monitor/helpers/format.ts`, `components/charts/histogram.tsx`: the only clamps for extremes.
- Backend: `utils/formatters.py`, `questions/serializers/common.py`, `notifications/services.py`, `utils/the_math/aggregations.py`.

**Radiant**
- `apps/web/src/features/projects/canvas/forecasting/probability-percent.ts`.
- `apps/web/src/features/projects/canvas/forecasting/forecasting-preview.ts`.
- `apps/web/src/features/projects/canvas/forecasting/histogram-model.ts`.
- `packages/forecasting/src/format-money.ts`, `packages/forecasting/src/math/calendar.ts`, `packages/forecasting/src/model-stats.ts`.
- `docs/decisions/formula-language.md`, `docs/decisions/forecasting-model.md`, `design.md`.

**Autocast**
- `frontend/src/api/probability.ts`.
- `frontend/src/lib/precision.ts`, mirrored in `backend/src/core/precision.ts`.
- `frontend/src/lib/readout.ts`, `frontend/src/lib/spread.ts`, `frontend/src/lib/dates.ts`.
- `frontend/src/widget/format.ts`, `frontend/src/widget/shape.ts`.
- `backend/src/core/aggregateLine.ts`, `backend/src/mcp/copy.ts`.
- `docs/design-system/design.md`.

## Changelog

| Date | Change |
|---|---|
| 2026-12-14 | First survey of all three platforms and draft of the proposed shared rules. |
