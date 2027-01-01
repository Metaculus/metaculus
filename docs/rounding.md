# Rounding and number display

How a forecasting product rounds and formats the numbers people read:
- probabilities;
- quantities;
- dates;
- changes;
- scores, counts and money;
- the text agents receive.

The rules apply to every surface: web and app UI, charts, emails, share images, exports, and API or agent responses.

## Keeping this doc current

- **One home per rule.** A rule lives here, and a product's code implements it. A product that needs to depart from a rule changes the rule here, with the reason, rather than keeping an undocumented exception.
- **Keep one formatter.** Each product implements these rules in one tested formatting module. A copy in another language or service gets a test that fails when the two disagree.
- **Write the reason down.** Every rule below carries its reason. When a rule changes, rewrite it to describe the current state.

## Principles

1. **Show the digits the number supports, and no more.** That support comes from one of four sources:
   - how finely people can enter the value;
   - the uncertainty the forecast itself expresses;
   - sampling error, for simulated values;
   - what the author typed.
2. **Never show a false certainty or a false zero.**
   - A probability strictly between 0 and 1 never reads "0%" or "100%".
   - A non-zero amount never reads "0".
   - A region the reader can see on a chart never reads "0%".
3. **One value, one rendering.** A value reads the same on a card, in a table, in an email and in agent text. The exception: hovering or scrubbing a chart may deliberately show more digits.
4. **Derive from what is displayed.** Compute a change, a gap or a total from the rounded figures on screen, so the reader can check the arithmetic.
5. **Values shown together use one precision, and they stay distinct.** This covers a column, a quartile triple and the ticks of one axis. Raise the precision until no two different values look the same.
6. **Machines get full precision, prose gets rounded.** Structured fields carry raw values. Text written for people or agents follows this doc.
7. **A bound is not an estimate.** Say how much probability lies beyond a bound; never invent a value out there. Never present a range bound as if it were a median.
8. **A number comes with its meaning.** Give the unit, the interval's coverage and the kind of figure (mean, median, probability) alongside the number, never a bare figure.

## 1. Binary probabilities

**Rule**
- Write probabilities as percentages, and strip a trailing ".0" from a value shown on its own.
- Precision depends on where the number came from:

| Source | Precision | Example |
|---|---|---|
| A forecast people enter in steps of 0.1%, or an aggregate of such forecasts | 1 decimal | `12%`, `12.3%` |
| An aggregate with no meaningful sub-percent signal, or any compact surface | Whole percent between 5% and 95%; 1 decimal outside it | `62%`, `3.2%`, `99.6%` |
| A value someone typed | Exactly as typed | `50.5%`, `0.04%` |
| A computed or simulated value | At most 2 decimals above 1%, 2 significant figures below 1%, never finer than the standard error. Mark "≈" when rounding changed the value. | `≈53.1%` |

**Extremes.** Near 0% and 100%, show the figure itself, never a bound like `<1%` or `>99%`.
- Below 5% and above 95%, a whole percent hides most of the information, so show 1 decimal: `0.4%`, `3.2%`, `99.6%`. Strip a trailing ".0": `3%`.
- When 1 decimal still rounds to 0 or 100, add decimals until it doesn't: `0.04%`, `99.96%`.
- Only an exact 0 or 1 reads `0%` or `100%`, as after a resolution or for a mass pinned at a closed bound.

**Why.** Between 0.4% and 0.04% the odds differ tenfold, and a reader acting on a long shot needs to know which. A bound like `<1%` hides that difference.

**Values shown together** use the same number of decimals, so `12.0%` sits beside `7.5%` in a column.

**Colour and words**
- Colour may show roughly how likely an outcome is, in bands. The figure itself is always in the text colour, so the number says exactly how likely.
- In prose, a probability carries words for how far it is from even. Pair the figure with the phrase for its band:

  | Probability | Phrase |
  |---|---|
  | Under 5% | as close to ruled out as this gets |
  | Under 20% | leaning no, fairly confident |
  | Under 40% | leaning no, far from sure |
  | 40% to 60% | close to even, no lean either way |
  | Up to 80% | leaning yes, far from sure |
  | Up to 95% | leaning yes, fairly confident |
  | Above 95% | as close to settled as this gets |

  Example: "63%, leaning yes, far from sure."

**Input**
- Bound the range people can enter, for example [0.1%, 99.9%], when the scoring rule punishes extreme forecasts without limit.
- Accept typed decimals with either `.` or `,` as the decimal separator.
- Parse "50.5" by moving the decimal point in the text, not by dividing, so it stores exactly 0.505.

**Why.** Whole-percent rounding of a 0.3% forecast prints "0%", a certainty nobody stated. More digits than the input allows claim a precision nobody stated either.

## 2. Multiple choice

**Rule**
- **Show each option to 1 decimal,** stripping a trailing ".0": `24%`, `24.1%`.
- **Don't renormalise the display.** Rounded options may add up to 99.9% or 100.1%; leave them.
- **When options are folded into a group** ("Others (3)"), the group's figure is the sum of the unrounded values, rounded once.
- **List options in order of probability.** Fold the tail only when there are too many to list; say how many were folded.
- **In input,** check the sum in tenths of a percent to avoid float error. When rescaling the options to 100%, give the rounding leftover to the largest option.

**Why.** Whole percents routinely make an option set add up to 101%. Nudging one option to force 100.0% would show it differently from its true value, which breaks principle 3.

## 3. Numeric and discrete values

**Rule**
- **Default:** 3 significant figures, trailing zeros stripped. `12.3`, `123`, `12.3K`.
- **An aggregate that has an interval** (p10–p90, or q1–q3) may instead round each of its numbers to one digit below the interval's width:

  ```
  step = min(10^⌊log10(upper − lower)⌋ / 10, max(10^⌊log10|x|⌋ / 10, 1))
  ```

  Examples:

  | Interval | Median | Reads |
  |---|---|---|
  | 6 billion to 11 billion | 9,273,586,322 | `9.3B` |
  | 72.31 to 75.64 | 74.08 | `74.1` |
  | 189.23 to 385,773.41 | 3,289.4 | `3,300` |

- **Simulated values** round no finer than their standard error, `sd/√n`. Fewer iterations buy fewer digits.
- **A value known exactly** (stated by an author, or computed analytically) is shown exactly. It is never replaced by a sampled estimate of it.
- **Discrete questions** snap to a real outcome, never a value the question cannot resolve to.
- **Values shown together** start at the default precision and add digits until every distinct value reads differently. They keep trailing zeros only when another value in the set needs the decimal: `736, 850, 1.20K, 2.90K, 3.31K`.
- **Float dust is not precision.** Clean arithmetic noise (to 12 significant figures) before rounding, and snap to 0 a value within range/1000 of zero on a range that crosses zero.
- **Hover and cursor readouts** may show more digits. Round them to a value a person would name: a 1-2-5 step on linear axes, 2 significant figures on log axes, a whole day on date axes.

**Why.** A forecast of "6 to 11 billion" does not know its median to the person. Fixed significant figures over-state narrow intervals of large numbers, and can under-state tight intervals.

## 4. Compact notation, units and signs

**Rule**
- **Suffixes are uppercase: `K`, `M`, `B`, `T`.**
  - Abbreviate values from 10,000. Below that, show them in full with digit grouping: `1,234`.
  - Abbreviate counts from 1,000, to 2 significant figures: `1.2K`, `16K`.
  - Rounding carries into the next suffix (`999,999 → 1M`). A mantissa never drops zeros that hold a place (`100B`).
- **Very large and very small numbers:**
  - For people, write powers of ten as `×10ⁿ`: `1.2×10¹⁵`. Use this from 1e15 up and below 1e-3.
  - Where text may be typed back in, write e-notation: `1.2e15`.
- **Digit grouping:**
  - Group with a comma, or with the locale separator when the product is localised.
  - Fix one locale per surface.
  - Never group in values meant for machines.
- **Units:**
  - `%` attaches to the number: `5%`.
  - Any other unit follows after a space: `5 kg`, `2.5M widgets`.
  - A currency symbol goes before the number, but only when the unit is a structured currency field, never inferred from a title: `$1.2M`.
  - On axes, a unit longer than 3 characters appears only on the first and last tick.
- **Signs:**
  - Use the true minus sign `−` (U+2212) on display, outside any currency symbol: `−$4,200`.
  - Use `+` only for a positive change or score.
  - A value that rounds to zero carries no sign.

**Why.**
- Uppercase `K` matches `M`, `B` and `T`, and a parser can read it back.
- Abbreviating from 10,000 keeps four-digit figures exact while they still fit.

## 5. Ranges, intervals and bounds

**Rule**
- **Write a range with an en dash,** unspaced between bare numbers (`980–1,610`), spaced when either end has a unit or words (`Mar 2027 – Jun 2028`).
- **Always name the interval's coverage:** "80% interval", "middle 50%". Different intervals look identical when unlabelled.
- **Off-scale values:** `<` or `>` for an open bound, `≤` or `≥` for a closed bound. The long forms are "less than" and "more than".
- **Tails:** never invent a value for one. Give its probability instead: "90% chance it's above 120, and 6% that it's above 500, the top of the range".
- **Probability beyond a bound** follows §1. Show it from 1% up, or whenever a visible region needs a label.
- **The pinned guard:** when a median sits at a range bound (within 1e-4 of the scale), don't print it as an estimate. Say "N% chance it's above X" instead.

**Why.** "Between 80 and 80" is what a page prints when most forecasters land on the bound. The bound there is a limit of the scale, not an estimate.

## 6. Dates and times

**Rule**
- **Precision follows the span.** Measure the span as the smaller of the question's range and the distance from today, or from resolution if that is earlier:

  | Span | Format | Example |
  |---|---|---|
  | Under 1 week | date and time | `12 Mar 2028 14:00 UTC` |
  | Under 5 years | day | `12 Mar 2028` |
  | Under 50 years | month | `Mar 2028` |
  | Otherwise | year | `2028` |

- **Dates shown together** drop a year they all share: `2 Mar`, `1 Jun`.
- **Month names, never month numbers.** Choose one order of day and month per product and keep it everywhere; never write `03/12/2028`.
- **Time zones:**
  - Show question values in UTC, labelled: forecasts, aggregates and resolutions. Then a forecast and its resolution can never be a day apart.
  - Show activity timestamps in the viewer's local time: "last updated", run times, comments.
- **Machine and agent text** uses ISO 8601 `yyyy-mm-dd`.
- **Relative times** ("in 3 months", "2 hours ago") come with the absolute date. Switch to the absolute date alone after 7 days in the past.
- **Durations use one ladder,** with at most 1 decimal under 10 units: days below 60 days, months below 24 months, years beyond that. A year is 365.2425 days. Values shown together use one unit, chosen from the middle value.

**Why.** Day and month order differs by country; a written month name reads the same everywhere. Mixing local and UTC dates on one question shows the same moment as two different days.

## 7. Changes and movement

**Rule**
- **A probability change is in percentage points,** written "pp" or "points", never "%". `+3.2 pp`, "up 6 points".
- **Compute the change from the values shown,** at the precision they are shown at, so `41% → 47%` reads `+6 pp`.
- **A change that rounds to zero** reads "unchanged" or `±0`, or is hidden. Never `+0.0`.
- **Hide changes too small to matter.** Measure them as a distance between distributions, not as a raw difference.
- **Numeric changes** carry the question's unit. Date changes use the duration ladder in §6.
- **A relative change** ("+12.5%") is labelled as relative. It is never used for probabilities, and never when the base is 0.
- **In prose, use words** ("up 6 points"); arrows suit dense UI.

**Why.** "Rose by 5%" is ambiguous between 40% → 45% and 40% → 42%.

## 8. Scores, rankings and counts

**Rule**
- **Each score type has one precision,** the same on every surface that shows it.
- **Signs:** `+` above zero and `−` below, after rounding. No sign at zero.
- **Counts of people and items:** 2 significant figures from 1,000 (§4).
- **State only counts that count what they say.** If a count includes duplicates or raw links, don't present it as a count of sources.
- **Cut-offs based on rank** (top 1%, top 5%) round up, with a minimum count, so small groups still have a top.

## 9. Money, credits and elapsed time

**Rule**
- **Money has 0 or 2 decimals, never 1:** `$8`, `$8.00`, `$42.50`.
  - From $1M up, use 3 significant figures and a suffix: `$1.77M`.
- **A balance still available is floored,** so it never says there is more than there is. Charges round half up to the cent.
- **A non-zero amount never reads `$0`.** Below a cent, write `<$0.01`.
- **A usage percentage** reads 0% only when nothing has been used and 100% only when nothing is left. Otherwise it stays between 1% and 99%.
- **Elapsed work is a fact:** `45s`, `2m 10s`, `1h 5m`.
  - Don't show an ETA, a progress percentage or a typical duration that hasn't been measured.

## 10. Text for agents and APIs

**Rule**
- **Structured fields carry full precision:** probabilities as fractions, numbers unrounded, dates in ISO 8601 alongside any timestamp.
- **Prose inside tool results follows this doc:** percentages, not fractions, and the same rounding as the UI.
- **Agent instructions** tell the agent to report the result in the form the question asked for: a probability, a probability per option, or a median with a labelled interval.
  - The agent pairs each probability with its words from §1 and never presents it as certain.
  - It doesn't give its own estimate before the forecast, because that anchors the user.
- **Agent-callable simulations use a fixed seed,** so asking twice returns the same numbers.

## Review checklist

Before shipping a surface that shows numbers, check each item:

- [ ] No probability strictly between 0 and 1 reads 0% or 100%.
- [ ] No non-zero amount or visible region reads 0.
- [ ] The same value reads the same here as on the card, in email and in agent text.
- [ ] Values shown together use one precision and are distinct.
- [ ] Changes and totals match the displayed figures.
- [ ] Each interval names its coverage, and each number names its unit.
- [ ] Question dates are in UTC and use month names; activity times are local.
- [ ] Signs use `−` and `+`, with no sign on zero.
- [ ] Ranges use an en dash.
- [ ] The formatting comes from the product's formatting module, not a one-off `toFixed`.
