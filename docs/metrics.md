# Metrics

What Strapsight calculates, how, on which sources, and why it was done this way. Every number in the app follows from this page, together with the [specification](spec.md), which explains how the export is read and repaired.

| Metric | Where the method comes from |
|---|---|
| [Sleep regularity](#sleep-regularity) | Published formula, averaged in a different order |
| [Social jet lag](#social-jet-lag) | Published formula |
| [Chronotype](#chronotype) | Published measure and comparison values. The birds are ours |
| [Sleep debt](#sleep-debt) | Ours: a simple sum, not a validated measure |
| [Heart rate asleep](#heart-rate-asleep) | Ours: percentiles of your own nights |
| [Daily heart rate rhythm](#daily-heart-rate-rhythm) | Published method, with days in place of people |
| [What moved the nights](#what-moved-the-nights) | Ours: a regression on your own nights |
| [Active minutes](#active-minutes) | Published threshold and recommendation, simplified count |
| [Workouts](#workouts) | Ours: percentiles of your own workouts |
| [Body age](#body-age) | Experimental: published links, combined by us |
| [Recap](#recap) | Counts and records |

Numbers in brackets lead to the [references](#references). Each one says whether we checked the full text or only the abstract. Thresholds marked † are choices of this project and not values from the literature. They are named constants in the code, in [`src/strapsight/metrics`](../src/strapsight/metrics).

## Shared rules

### Three states for each minute
A minute is asleep, awake or **unknown**. Unknown means that no file has a record, usually because the strap was charging or not worn.

**Why:** the strap is often charged at the same time of day, and mostly while awake. Counting those minutes as awake, or ignoring that they cluster, would shift the results.

### Trips are left out
A trip lasts from the end of the last night at home to the start of the next one. Trips are left out of the results, except for sleep debt, active minutes, workouts and the recap.

**Why:** most metrics describe usual habits, and a change of time zone would look like an irregular life. The exceptions count what happened, wherever it happened.

### Intervals
A 95% interval says how much a result could change with other days of the same life. It comes from a moving block bootstrap: weeks of 7 consecutive days† are drawn again and again until they fill the calendar, 1,000 times†, and the result is calculated on each draw. The interval holds the middle 95% of those results. A draw without any usable day has no result and is left out.

- **Why blocks:** consecutive days resemble each other. Drawing single days would treat them as independent and make the interval too narrow. Whole weeks also keep the weekly cycle.
- **Why calendar days:** nights before and after a trip are weeks apart, and must not become neighbours.
- **Why a fixed seed:** the same export always gives the same numbers.
- **Limits:** the interval does not cover the errors of the strap. It is also somewhat too narrow, above all with little data. We measured by how much with invented people whose true values are known, and report it below for each metric.

### No number without enough data
Each metric has a minimum of data. Below it the app gives the reason, for example "9 of 14 valid days". A day counts if at least 80%† of its minutes, or of its bins, are known.

**Why:** a number calculated on a few days looks as solid as any other. The minimums are ours, because the sources study groups of people and give none for a single person.

### No scores
No result is called good or bad, and words such as "later" or "younger" appear only if the whole interval is on one side of zero.

**Why:** a score hides the choices behind it. The export also cannot tell what is normal for one person.

## Sleep

### Sleep regularity
*How likely are you to be in the same state, asleep or awake, at the same time on two consecutive days?*

**Calculation.** The Sleep Regularity Index of Phillips et al. [[1]](#references):

```math
\mathrm{SRI} = 200 \left( p - \tfrac{1}{2} \right)
```

where *p* is the share of pairs of minutes, 24 hours apart, with the same state. 100 means identical days, 0 a match half of the time, and −100 opposite days.

Only pairs with two known states count. *p* is calculated for each of the 1,440 minutes of the day and then averaged:

```math
p = \frac{1}{1440} \sum_{m=1}^{1440} \frac{\text{pairs of days with the same state at minute } m}{\text{pairs of days known at minute } m}
```

**Why this way**
- **This index and not the variation of bedtimes:** it uses the whole day, so naps and broken nights count too. It also needs no definition of when a night begins.
- **An average for each minute first:** the published formula averages all pairs together. Where data are missing every evening, evenings would weigh less. With complete data the two are equal, and a test checks it.
- **A trend over 28 days†:** four whole weeks contain the same number of free days, whenever they start.

**Needs:** 14 pairs of days† with 80% of the minutes known, and data at every minute of the day. The trend needs the same within its 28 days, and is blank otherwise.

**Interval:** in simulations it held the true value 92% of the time with about a year of data, and 84% with 60 days.

**Limits:** lying still can be recorded as sleep. Zero is not the score of any random sleeper, but of one who sleeps half of the time.

### Social jet lag
*How much later do you sleep on free days than on workdays?*

**Calculation.** The formula of Roenneberg et al. [[3]](#references), for the concept of Wittmann et al. [[2]](#references):

```math
\mathrm{SJL} = \mathrm{MSF} - \mathrm{MSW} \qquad \text{midpoint} = \text{start} + \frac{\text{end} - \text{start}}{2}
```

MSF and MSW are the mean midpoints of sleep on free days and on workdays, in local time. A night belongs to the day on which it ends.

**Why this way**
- **The sign is kept:** some people sleep earlier on free days, and an absolute value would hide it.
- **The day of waking up decides:** it is the alarm clock of the next morning that limits a night. The night before Saturday is therefore free.
- **Hours since local midnight:** a clock change during the night does not move the midpoint.
- **Free days are a setting:** Saturday and Sunday at first. The app has no calendar of national holidays, because it would be wrong for people in other countries and jobs. Periods off work can be added.

**Needs:** 8 free nights and 20 work nights†, as in four ordinary weeks.

**Interval:** it held the true value about 81% of the time with 5 weeks of data, 90% with 2 months and 95% with a year.

**Limits:** the definition assumes no alarm clock on free days, which the export cannot tell. The metric is unsuitable for irregular shifts. Part of the difference comes from catching up on sleep.

### Chronotype
*Are you an early or a late type, compared with other people?*

**Calculation.** The mean midpoint of sleep on free days, MSF, placed among 53,689 people in the United States studied by Fischer et al. [[8]](#references):

| Midpoint | Meaning in the study | Our bird |
|---|---|---|
| Before 02:24 | The earliest quarter | Skylark |
| 02:24 to 03:26 | Up to the mean | Robin |
| 03:26 to 04:15 | From the mean to the latest quarter | Nightingale |
| 04:15 to 06:00 | The latest quarter | Nightjar |
| After 06:00 | "Very late" | Owl |

**Why this way**
- **Free days only:** on workdays the alarm clock decides, more than preference.
- **Weekends of a large study:** it measured the same quantity, the midpoint of sleep, so no questionnaire is needed.
- **No correction for catching up on sleep:** a common version of the measure corrects the midpoint for sleep lost on workdays. The study could not apply it, so we do not either: the two numbers must mean the same thing.
- **Birds:** five names are easier to remember than quarters. They are not part of the study.

**Needs:** 8 free nights†.

**Limits:** types change with age, which this comparison leaves out. The study asked about one night per person, so its groups are wider than those of usual habits would be.

### Sleep debt
*How far are the last 14 days from the sleep you want?*

**Calculation**

```math
\text{debt} = \left( \text{target} - \text{mean sleep per day} \right) \times \text{valid days}
```

over the valid days, those with a recorded night, among the last 14. A night counts for the day of waking up, a nap for the day on which it happens. A negative debt is shown as a surplus.

**Why this way**
- **A simple indicator:** we found no original paper that defines this popular sum, so the app does not present it as a validated measure.
- **14 days:** the length of the experiment of Van Dongen et al. [[5]](#references), in which short nights kept adding up.
- **The target is a setting, and three are always shown:** sleep needs differ between people [[4]](#references) and cannot be read from an export. The result for 7, 8 and 9 hours shows that the target matters more than any other source of uncertainty. For this reason there is no interval, which would suggest a precision that is not there.
- **8 hours at first:** the experiment above estimated a need of about 8.2 hours, and the recommendation for adults is 7 or more [[6]](#references).
- **Naps are included and also shown apart:** they are sleep, but the strap sometimes records some that never happened.
- **A missing night is missing:** counting it as zero hours would invent a debt.

**Needs:** 11 valid days of 14†, about 80%.

**Limits:** longer nights make up for shorter ones, which is an assumption. A night cut short by an empty battery looks like a short night. A nap on a day of travel between time zones can be missed.

## Heart

### Heart rate asleep
*Was a night like your other nights?*

**Calculation.** The value of a night is the mean heart rate of its minutes asleep. The usual range goes from the 10th to the 90th percentile† of the nights at home, so 8 nights in 10 are inside it. The same range is calculated for every 10 minutes since falling asleep. The lowest point is the lowest mean of 10 minutes.

**Why this way**
- **Your own nights and not other people:** the question is whether one night was unusual for you, and other people cannot answer it.
- **Percentiles:** they need no assumption on the shape of the distribution.
- **Heart rate from its own file:** the sleep file has a heart rate column too, but in the export examined it belongs to another day.
- **Means of 10 minutes for the lowest point:** a single minute can be an error of the sensor.

**Needs:** 14 nights† with heart rate for at least half of the night. The curve ends where fewer than 14 nights are long enough.

**Limits:** the range covers the whole recording, so a slow change over the year makes it wider. It does not say why a night is different. The sleep stages shown next to it are estimates of the strap, which Strapsight does not check.

### Daily heart rate rhythm
*What is the level, size and timing of your average day?*

**Calculation.** The cosinor method, described by Cornelissen [[7]](#references). Heart rate is averaged in bins of 15 minutes†, and a wave with a period of 24 hours is fitted to each day with least squares:

```math
y(t) = M + \beta \cos\frac{2\pi t}{24} + \gamma \sin\frac{2\pi t}{24} + e(t)
```

The coefficients are averaged across days, and give the mean level *M*, the amplitude *A* and the time of the peak:

```math
A = \sqrt{\beta^2 + \gamma^2} \qquad t_{\text{peak}} = \frac{24}{2\pi}\,\mathrm{atan2}(\gamma, \beta)
```

**Why this way**
- **One wave, always drawn over the real day:** in the export examined, heart rate jumps after waking up and stays high until evening. A second wave of 12 hours would follow it better, but would be harder to explain and has no single peak. The app keeps the published method and says how much of the average day the wave explains. When that share is low, the peak is only the centre of the higher part of the day.
- **Days in place of people:** the published population method averages the coefficients of many people. Here the days of one person take their place.
- **Workouts and the hour after them† are left out:** their time of day would move the curve. The result with workouts is shown next to it.
- **The interval draws whole days:** neighbouring minutes are alike, so the usual formulas would give an interval that is too narrow [[7]](#references).

**Needs:** 14 days† with 80% of the bins and no gap over 3 hours†. If the strap records less often than every 15 minutes, bins last 30.

**Interval:** it held the true value about 81% of the time with a month of data, 86% with 2 months and 92% with a year.

**Limits:** activity, meals and sleep drive this curve. It does not measure the body clock.

### What moved the nights
*Is your heart rate asleep different after some kinds of day?*

**Calculation**

```math
\text{rate} - \text{median of the 29 days around} = a + b_1\,\text{workout} + b_2\,\text{late start} + b_3\,\text{many steps}
```

Each *b* is the difference in beats per minute, estimated with least squares.

| Kind of day | Definition |
|---|---|
| Workout | The day before the night has a recorded workout |
| Late start | Falling asleep at least 1 hour† later than the median of the 29 days around |
| Many steps | The day before is in your top quarter† for steps |

**Why this way**
- **The three together:** one day can have a workout, many steps and a late evening. Three separate comparisons would count the same effect more than once.
- **The median of the month† around:** heart rate and habits can change with the seasons. Without it, a summer with more walks could look like an effect of walking.
- **Your own limits for "late" and "many":** a fixed hour or number of steps would leave some people without a single such day.

**Needs:** 10 nights with and 10 without each kind of day†. A kind of day with fewer is left out.

**Interval:** in simulations with independent nights it held the true value in about 91 to 94% of cases with 3 months of data, and 95% with 6 months or more.

**Limits:** this is a comparison and not an experiment. Days with a workout can differ in ways that the export does not have, such as dinner, alcohol or stress. With three comparisons, one that looks clear by chance is more likely than with one.

## Activity

### Active minutes
*How much do you move in a week?*

**Calculation.** The minutes of the last 7 days that are inside a recorded workout or have 100 steps or more. A minute that is both counts once. Weeks are counted back from the last day.

**Why this way**
- **100 steps a minute:** the rounded value for moderate effort in adults, from a review of 38 studies [[13]](#references).
- **150 to 300 minutes a week:** the recommendation of the World Health Organization [[14]](#references), shown next to the result.
- **Workouts count in full:** in strength training or cycling there are few steps to count.
- **No heart rate zones:** we could not check a source for their limits, and they need a maximum heart rate that the export does not have.

**Needs:** 5 of the last 7 days† with 80% of the minutes known.

**Limits:** a hard minute counts double in the recommendation and once here, so the total can be too low. A gentle workout counts in full, so it can be too high.

### Workouts
*How did your heart work, compared with your other workouts of the same type?*

**Calculation.** For each workout: length, mean and highest minute of heart rate, and the fall after the end. The fall is the higher of the last two minutes minus the value 2 minutes after the end. The usual range goes from the 10th to the 90th percentile† of the mean heart rate of the workouts of one type. The habit is counted in whole weeks from Monday to Sunday: the median number of workouts, the weeks with at least one, and the longest run of them.

The export gives each sport a number. The names come from the documentation of Zepp [[17]](#references). Below 50 the numbers differ from it, and the names come from two other programs that read the same data, [zepp-fit-extractor](https://github.com/H3llK33p3r/zepp-fit-extractor) and [Mi-Fit-and-Zepp-workout-exporter](https://github.com/rolandsz/Mi-Fit-and-Zepp-workout-exporter). Two were confirmed only by the owner of the export examined: 16, bodyweight exercises, and 223, an activity that the strap detected by itself. Any other number is shown as it is.

**Why this way**
- **The same type only:** a run and a strength session have different heart rates for reasons that are not fitness.
- **The fall has no trend and no judgement:** studies measure it from the peak of a maximal test in a laboratory [[15]](#references), and wrist sensors see it late [[16]](#references). In daily life people also slow down before stopping. It stays a fact about one workout.
- **No pace, distance or calories:** the first two are nearly always missing in the export examined, and the third is an estimate that cannot be checked.
- **No training load:** the common ones need a maximum heart rate or its zones.

**Needs:** 10 workouts of one type†, of at least 10 minutes† and with heart rate for half of the time. Shorter ones are listed but not compared, because many are started by mistake.

**Limits:** a workout that was not recorded cannot be seen, so the counts per week are minimums.

## Body age
*How many years do some habits add to your age, or take away? This is an experimental indicator and not a validated measure.*

### Calculation
Studies report how much more often people with a habit die than others, as a hazard ratio (HR). The risk of dying grows by about 10% with each year of age, so a ratio can be read as years. This idea is described by Spiegelhalter [[9]](#references):

```math
\text{years} = 10 \times \ln \frac{\mathrm{HR}(\text{your value})}{\mathrm{HR}(\text{value worth zero years})} \qquad \text{body age} = \text{age} + \sum \text{years}
```

| Habit | How it is measured | Link to mortality | Worth zero years |
|---|---|---|---|
| Heart rate asleep | Mean of the nights at home | 1.09 for 10 bpm more [[10]](#references), a straight line from 45 to 90 bpm | 60 bpm for men and 64 for women [[18]](#references), 62 if the sex is not given† |
| Steps and training | Mean of the days with 80%† of the minutes known | 1, 0.60, 0.55 and 0.47 at 3,553, 5,801, 7,842 and 10,901 steps [[11]](#references) | 8,000, or 6,000 from the age of 60: where the risk starts to level off [[11]](#references) |
| Strength training | Minutes a week of strength, core and bodyweight workouts | 1 at 0 minutes and 0.83 (0.79 to 0.86) at 40 [[19]](#references) | 40 minutes |
| Hours of sleep | Mean of the nights at home, without naps | 1.29 (1.09 to 1.52) at 5 hours against 7, measured at the wrist [[20]](#references) | 7 hours |
| Sleep regularity | [The index above](#sleep-regularity) | 1, 0.80, 0.75, 0.72 and 0.70 at 65.1, 75.6, 81.0, 85.2 and 89.8 points, adjusted for physical activity [[12]](#references) | 81.0, the middle group of the study |
| Weight for height | Body mass index, only if both are given | 1.51, 1.13, 1.00, 1.00, 1.07, 1.20, 1.45, 1.94 and 2.76 in the groups that start at 15, 18.5, 20, 22.5, 25, 27.5, 30, 35 and 40, each placed at its middle†, with 1.00 from 20 to 25 [[21]](#references) | 20 to 25, the lowest risk |

Between two points the logarithm of the ratio is interpolated. Beyond the outer ones it stays the same, because the studies say nothing there.

**Example** with an invented person:

| Habit | Value | Years |
|---|---|---|
| Heart rate asleep, sex not given | 66 bpm | +0.34 |
| Steps | 6,500 a day | +0.65 |
| Strength training | 20 minutes a week | +0.93 |
| Hours of sleep | 6.5 | +0.64 |
| Sleep regularity | 75.6 | +0.65 |
| Body mass index | 26.25 | +0.68 |
| **Sum** | | **+3.89** |

For the first row: 10 × ln(1.09) × (66 − 62) / 10 = 0.34 years. The decimals are here to follow the calculation, and the app shows one.

### Why these habits
They follow the Healthspan feature of WHOOP [[18]](#references), as far as this export allows. Its white paper gives the habits and their goals but not the ratios behind them, so we took those from published studies.

Three of its habits are missing on purpose:
- **Time in heart rate zones** would count the same activity as steps twice.
- **Oxygen uptake** would have to be estimated from heart rate, weight and age, which are already counted. The error of such an estimate, 1.45 MET, is worth about 15 years at the rate at which fitness declines with age [[22]](#references).
- **Lean body mass** needs a special scale.

Other known methods need data that the export does not have: PhenoAge [[24]](#references) and the method of Klemera and Doubal [[25]](#references) are used with blood tests, and CosinorAge [[23]](#references) needs the acceleration of the wrist.

### Why it is calculated this way
- **Zero years is the recommended value:** at first it was a typical value. The question of most people is how far they are from what is advised, and a typical habit is not always a healthy one. Only regularity has no recommendation, so it keeps the middle group.
- **Heart rate asleep and not during the day:** an earlier version used the still minutes of the day, which include coffee, work and standing, and gave values that were too high. Asleep, none of that counts. The studies measured heart rate at rest while awake, so the same 10 beats may not be worth exactly the same.
- **Workouts count as steps:** the strap records few or no steps in many of them. Each minute of running, cycling, swimming or rowing therefore counts as at least 100 steps, a moderate walk [[13]](#references).
- **"Goal reached" instead of more years:** for strength, sleep and weight nothing is gained beyond the goal. For strength, the study finds the lowest risk at about 40 minutes. The benefit then shrinks and is gone at about 140, on evidence rated very low, so the app does not follow it back up. A long sleep can be the result of an illness and not its cause. WHOOP stops counting in the same way, though farther from the goal: above 2 hours of strength and 9 hours of sleep.
- **No workout at all is not zero strength:** it is more likely that the person does not record workouts, so the habit is left out.
- **Age, sex, height and weight are typed in:** the export has them, but in a file with the name and birthday of its owner, which the app never opens.

### Interval and limits
The interval combines other days of the same life, with the bootstrap, and the published intervals of the ratios. Each point of a study is drawn independently, which makes it slightly too wide.

**Needs:** 14 days† each with steps, a night and heart rate asleep, and a result for sleep regularity.

- These are differences between groups of people, not effects of changing a habit.
- The habits overlap, so the sum is probably too large. WHOOP corrects for this with the data of its members, which a single export cannot do.
- The body mass index cannot tell muscle from fat.
- The people in the studies were mostly older adults.
- A wrist strap is not a clinical measurement.

## Recap
Counts and records: heart beats, steps, workouts and their hours, the sport with most workouts, the longest night, the one that began latest, the one that ended earliest, and the lowest mean heart rate of 10 minutes.

- **Beats are a minimum:** they are counted only while the strap records.
- **Distance:** steps are turned into kilometers with 70 cm a step†, and the card says so.
- **Activities that the strap detected by itself** have no sport, so they are left out when choosing the main one.
- **Body age is not here:** the page promises counts, and that is an estimate.

## What was left out
| Idea | Why |
|---|---|
| Heart rate variability, blood oxygen, skin temperature, stress | The export does not have them |
| A check of the sleep stages | It needs a reference measurement, such as a sleep laboratory |
| Forecasts of the next night | One person's year is too little data for an honest one |
| A single health score | It would hide the methods that this page explains |

## References
1. Phillips AJK et al. (2017). Irregular sleep/wake patterns are associated with poorer academic performance and delayed circadian and sleep/wake timing. *Scientific Reports* 7:3216. [doi:10.1038/s41598-017-03171-4](https://doi.org/10.1038/s41598-017-03171-4). Formula checked in the full text.
2. Wittmann M et al. (2006). Social jetlag: misalignment of biological and social time. *Chronobiology International* 23(1-2):497-509. [doi:10.1080/07420520500545979](https://doi.org/10.1080/07420520500545979). Abstract only.
3. Roenneberg T et al. (2019). Chronotype and social jetlag: a (self-)critical review. *Biology* 8(3):54. [doi:10.3390/biology8030054](https://doi.org/10.3390/biology8030054). Formula checked in the full text.
4. Kitamura S et al. (2016). Estimating individual optimal sleep duration and potential sleep debt. *Scientific Reports* 6:35812. [doi:10.1038/srep35812](https://doi.org/10.1038/srep35812). Abstract only.
5. Van Dongen HPA et al. (2003). The cumulative cost of additional wakefulness. *Sleep* 26(2):117-126. [doi:10.1093/sleep/26.2.117](https://doi.org/10.1093/sleep/26.2.117). Abstract only.
6. Watson NF et al. (2015). Recommended amount of sleep for a healthy adult. *Sleep* 38(6):843-844. [doi:10.5665/sleep.4716](https://doi.org/10.5665/sleep.4716). Checked in the full text.
7. Cornelissen G (2014). Cosinor-based rhythmometry. *Theoretical Biology and Medical Modelling* 11:16. [doi:10.1186/1742-4682-11-16](https://doi.org/10.1186/1742-4682-11-16). Formula checked in the full text.
8. Fischer D et al. (2017). Chronotypes in the US: influence of age and sex. *PLoS ONE* 12(6):e0178782. [doi:10.1371/journal.pone.0178782](https://doi.org/10.1371/journal.pone.0178782). Values checked in the full text.
9. Spiegelhalter D (2016). How old are you, really? Communicating chronic risk through "effective age" of your body and organs. *BMC Medical Informatics and Decision Making* 16:104. [doi:10.1186/s12911-016-0342-z](https://doi.org/10.1186/s12911-016-0342-z). Checked in the full text.
10. Zhang D et al. (2016). Resting heart rate and all-cause and cardiovascular mortality in the general population: a meta-analysis. *CMAJ* 188(3):E53-E63. [doi:10.1503/cmaj.150535](https://doi.org/10.1503/cmaj.150535). Abstract only.
11. Paluch AE et al. (2022). Daily steps and all-cause mortality: a meta-analysis of 15 international cohorts. *Lancet Public Health* 7(3):e219-e228. [doi:10.1016/S2468-2667(21)00302-9](https://doi.org/10.1016/S2468-2667%2821%2900302-9). Abstract only.
12. Windred DP et al. (2024). Sleep regularity is a stronger predictor of mortality risk than sleep duration: a prospective cohort study. *Sleep* 47(1):zsad253. [doi:10.1093/sleep/zsad253](https://doi.org/10.1093/sleep/zsad253). Tables 1 and 2 checked in the full text.
13. Tudor-Locke C et al. (2018). How fast is fast enough? Walking cadence (steps/min) as a practical estimate of intensity in adults: a narrative review. *British Journal of Sports Medicine* 52(12):776-788. [doi:10.1136/bjsports-2017-097628](https://doi.org/10.1136/bjsports-2017-097628). Abstract only.
14. Bull FC et al. (2020). World Health Organization 2020 guidelines on physical activity and sedentary behaviour. *British Journal of Sports Medicine* 54(24):1451-1462. [doi:10.1136/bjsports-2020-102955](https://doi.org/10.1136/bjsports-2020-102955). Checked in the full text.
15. Cole CR et al. (1999). Heart-rate recovery immediately after exercise as a predictor of mortality. *New England Journal of Medicine* 341(18):1351-1357. [doi:10.1056/NEJM199910283411804](https://doi.org/10.1056/NEJM199910283411804). Abstract only.
16. Bretonneau Q et al. (2024). Accuracy of heart-rate-recovery parameters assessed from a wrist-worn photoplethysmography monitor (Polar Unite). *International Journal of Sports Physiology and Performance* 19(1):13-18. [doi:10.1123/ijspp.2023-0120](https://doi.org/10.1123/ijspp.2023-0120). Abstract only.
17. Zepp Health. Workout Extension, appendix with the workout type values. [Zepp OS developers documentation](https://docs.zepp.com/docs/guides/workout-extension/quick-start/). Checked on the page.
18. WHOOP (2025). Advancing personalized longevity insights with wearable data: the WHOOP Healthspan feature. White paper, read from a [copy](https://bengreenfieldlife.com/wp-content/uploads/2025/09/WHOOP_2025_White_Paper_Healthspan.pdf.pdf).
19. Momma H et al. (2022). Muscle-strengthening activities are associated with lower risk and mortality in major non-communicable diseases. *British Journal of Sports Medicine* 56(13):755-763. [doi:10.1136/bjsports-2021-105061](https://doi.org/10.1136/bjsports-2021-105061). Checked in the full text. Every study in it took aerobic activity into account.
20. Saint-Maurice PF et al. (2024). Associations between actigraphy-measured sleep duration, continuity, and timing with mortality in the UK Biobank. *Sleep* 47(3):zsad312. [doi:10.1093/sleep/zsad312](https://doi.org/10.1093/sleep/zsad312). Abstract only.
21. Global BMI Mortality Collaboration (2016). Body-mass index and all-cause mortality. *Lancet* 388(10046):776-786. [doi:10.1016/S0140-6736(16)30175-1](https://doi.org/10.1016/S0140-6736%2816%2930175-1). Checked in the full text. Adjusted for age and sex.

Considered and not used:

22. Jurca R et al. (2005). Assessing cardiorespiratory fitness without performing exercise testing. *American Journal of Preventive Medicine* 29(3):185-193. [doi:10.1016/j.amepre.2005.06.004](https://doi.org/10.1016/j.amepre.2005.06.004). Table 5 checked.
23. Shim J et al. (2024). Circadian rhythm analysis using wearable-based accelerometry as a digital biomarker of aging and healthspan. *npj Digital Medicine* 7:146. [doi:10.1038/s41746-024-01111-x](https://doi.org/10.1038/s41746-024-01111-x).
24. Levine ME et al. (2018). An epigenetic biomarker of aging for lifespan and healthspan. *Aging* 10(4):573-591. [doi:10.18632/aging.101414](https://doi.org/10.18632/aging.101414).
25. Klemera P, Doubal S (2006). A new approach to the concept and computation of biological age. *Mechanisms of Ageing and Development* 127(3):240-248. [doi:10.1016/j.mad.2005.10.004](https://doi.org/10.1016/j.mad.2005.10.004).
