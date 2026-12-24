# Strapsight: specification

This describes version 0.1.0.

Strapsight reads a Zepp export from an Amazfit Helio Strap and reports sleep and heart rate metrics. Each metric comes with its method, uncertainty and limits. It is unofficial, not affiliated with Zepp or Amazfit, and not a medical device.

## 1. Scope

**Included:**
- export reading and cleaning, and a data quality report;
- metrics on sleep (regularity, social jet lag, chronotype, sleep debt), on the heart (rate asleep, daily rhythm, what moved the nights) and on activity (active minutes, workouts);
- an experimental body age, and a recap of counts and records;
- a demo with synthetic data, a private mode that runs on the user's computer, and a version that runs entirely in the browser and can be installed on a phone.

**Not planned:** a database or user accounts. The app is a small tool that each person runs on their own export, so there is nothing to store.

**Not included:** uploads to a hosted server, other devices, a check of the sleep stages, forecasts, medical advice.

## 2. Reading the export

| Input | Used for |
|---|---|
| `SLEEP_MINUTE` | Sleep and wake, minute by minute (main sleep source) |
| `SLEEP` | Checking `SLEEP_MINUTE`, and working out the time zone |
| `HEARTRATE_AUTO` | Heart rate, and whether the strap was worn |
| `ACTIVITY_MINUTE` | Steps, and an independent check of sleep dates |
| `SPORT` | Excluding workouts from the heart rate rhythm |

`USER` is never opened. The remaining files are ignored.

Zepp delivers the export as a password-protected ZIP (AES-256). The app asks for that password and also accepts a ZIP without one. The Python standard library cannot decrypt AES, so the package uses `pyzipper`. The analysis package can also read an extracted folder.

### 2.1 Date shift in `SLEEP_MINUTE`
In the export examined so far, `SLEEP_MINUTE` is dated one day late. Once it is moved back, almost every night matches `SLEEP` to the minute in every stage. Steps recorded during sleep nearly disappear, which confirms that `SLEEP` has the right date.

One export cannot show whether this always happens, so the shift is measured each time:

1. For each shift from -2 to +2 days, count the nights whose stage totals match `SLEEP` exactly.
2. Accept the best shift only if at least 90% of nights match.
3. Check it against steps: the accepted shift must also give the fewest minutes with steps during sleep.
4. Show the shift in the quality report. If no shift passes, sleep metrics are "not calculable".

The `hr` column of `SLEEP_MINUTE` is ignored, because it holds the heart rate of the wrong day. Heart rate always comes from `HEARTRATE_AUTO`.

### 2.2 Time zones
`SLEEP` is in UTC and the minute files are in local time without a zone. After the date fix, the difference between them gives the UTC offset of each night.

- An offset is accepted if sleep start and end agree within 2 minutes. If only one end gives a plausible offset, it is used and the night is flagged.
- Between two nights with the same offset, that offset applies.
- Between two nights with different offsets, the clock changed at an unknown moment. Each minute is read with every offset from the old to the new one. It gets a state only if all readings agree, for example if the person was awake in all of them. Otherwise it is unknown. Its heart rate is not used, because its exact time is not known.
- The user sets a home time zone. A night is "away" when its offset differs from the one expected at home on that date.
- When clocks go forward, the export keeps the old time until the morning, so the same rule applies. When they go back, heart rate and steps count minutes from midnight and end the day with `24:00`-`24:59`, while `SLEEP_MINUTE` already uses the new time. On days with `24:xx` labels, heart rate is therefore placed with the offset of the night before.

### 2.3 Nights and minute states
- Sleep minutes separated by gaps of up to 30 minutes form one episode. A night is the longest episode of at least 180 minutes, assigned to the date of waking up.
- Every minute has one of three states:

| State | Rule |
|---|---|
| Asleep | `SLEEP_MINUTE` reports a sleep stage |
| Awake | `SLEEP_MINUTE` reports `WAKE`, or there is no sleep record but the strap was recording heart rate |
| Unknown | Neither file has a record: the strap was probably charging or not worn |

Unknown never counts as awake.

A strap lying on its charger can be mistaken for a sleeping person. A sleep episode with heart rate for less than half of its minutes† is therefore left out, and the quality report counts it. False naps with heart rate cannot be told from real ones.

### 2.4 Exports from other people
Only one real export has been examined, so the code measures instead of assuming, and the same rules apply to everyone:

| What can differ | Rule |
|---|---|
| Date shift | Measured in every export (2.1) |
| Time zone, travel, clock changes | Taken from the data; the browser suggests the home time zone |
| How often heart rate is recorded | The usual interval is measured. Up to 30 minutes, each record covers the time to the next one |
| Sleep at unusual hours | A night is the longest sleep of the day, at any time |
| Missing files | `HEARTRATE_AUTO`, `ACTIVITY_MINUTE` and `SPORT` are optional. Metrics that need them are "not calculable" |
| Unknown sleep stages or formats | An error says what is not recognised |

The app asks the user only for what the files it reads do not contain: home time zone, free days and sleep target, which have a default, and an optional age, sex, height and weight.

## 3. Metrics

Thresholds marked † are design choices of this project, not values from the literature. They are named constants in the code.

**Uncertainty.** Consecutive days are not independent, so intervals come from a moving block bootstrap: 7-day blocks†, 1,000 resamples, 95% percentile interval, fixed seed. They cover day-to-day variation only, not the measurement error of the strap. They are somewhat too narrow: in simulations with moderately similar consecutive days, the 95% interval held the true value 92% of the time with about a year of data, and 84% with 60 days.

**Trips** are excluded from headline values and shown separately in charts. A trip lasts from the end of the last night at home to the start of the next one.

### 3.1 Sleep regularity
How likely the user is to be in the same state, asleep or awake, at the same time on consecutive days.

```
SRI = 200 × (p − 1/2)
p   = share of minute pairs 24 h apart that have the same state
```

100 means identical days. The scale goes down to −100.

**Missing data.** Only pairs with two known states count. Missing minutes are not spread evenly: the strap is often charged at the same time of day, usually while awake. To limit this bias, `p` is computed for each of the 1,440 minutes of the day and then averaged. With complete data this equals the published formula.

- **Minimum data†:** 14 day pairs with at least 80% known minutes, and data at every minute of the day. The trend needs the same within its 28 days, and is left blank otherwise.
- **Shown:** the value with its interval, and a 28-day rolling trend.
- **Limits:** quiet wakefulness can be recorded as sleep. A random sleeper scores 0 only if they sleep half of the time. No "good" or "bad" label is given.
- **Source:** Phillips et al. 2017 [1].

### 3.2 Social jet lag
How much later the user sleeps on free days than on workdays.

```
SJL      = MSF − MSW
MSF, MSW = mean midpoint of sleep on free days and on workdays
midpoint = start + (end − start) / 2, local time
```

The sign is kept: positive means later on free days. A night belongs to the day on which it ends. Midpoints are hours since local midnight, so a clock change during the night does not move them. Nights on trips are left out. Free days default to Saturday and Sunday. The user can change the weekdays and add date ranges such as holidays.

- **Minimum data†:** 8 free nights and 20 work nights.
- **Shown:** the difference with its interval, and the distribution of midpoints in both groups.
- **Interval:** in simulations it contains the true difference in about 81% of cases with 5 weeks of data, 90% with 2 months and 95% with a year. With little data it is too narrow.
- **Limits:** the original definition assumes no alarm clock on free days, which the export cannot tell. Irregular shifts make the metric unsuitable. The difference also partly reflects catching up on sleep.
- **Sources:** concept from Wittmann et al. 2006 [2]; formula from Roenneberg et al. 2019 [3].

### 3.3 Chronotype
Whether the user is an early or a late type, compared with other people.

```
MSF = mean midpoint of sleep on free days
```

The midpoint, free days and trips follow 3.2. Fischer et al. measured the midpoint of sleep on weekends in 53,689 people in the United States and reported when a quarter of them were earlier (02:24) and later (04:15), the mean (03:26), and the start of "very late" types (06:00). These values divide people into five groups. Each has the name of a bird, which is ours and not the study's.

- **Minimum data†:** 8 free nights.
- **Shown:** the bird, the midpoint with its interval, and its place among the groups.
- **Limits:** an alarm clock on free days is not known. Types change with age, which this comparison leaves out. The study asked about one night per person, so its groups are wider than those of usual habits would be.
- **Source:** Fischer et al. 2017 [8].

### 3.4 Sleep debt
How far recent sleep is from a target chosen by the user.

```
shortfall per night = target − mean sleep per day, over valid days in the last 14
sleep debt          = shortfall per night × number of valid days
```

A night counts for the day of waking up, a nap for the day on which it happens. Naps are included and also shown apart, because the strap can record false ones. Days on trips count too. Longer nights offset shorter ones. A negative result is shown as a surplus.

- **Target:** a visible setting, 8 hours by default. The result is always shown for 7, 8 and 9 hours too, because the target matters more than any other source of uncertainty.
- **Minimum data†:** 11 valid days out of 14, where a valid day has a recorded night. A missing night is missing, never zero hours.
- **Limits:** the export cannot reveal how much sleep a person needs, and needs differ between people [4]. Whether extra sleep fully repays lost sleep is an assumption. A night cut short by an empty battery looks like a short night. A nap on a day of travel between time zones can be missed.
- **Sources:** we found no original paper that defines this exact sum, so it is presented as a simple indicator and not as a validated measure. A 14-day window matches the length of the experiment in Van Dongen et al. 2003 [5], which estimated a limit of 15.84 hours awake per day, or about 8.2 hours of sleep. The consensus recommendation for adults is 7 hours or more [6].

### 3.5 Daily heart rate rhythm
The average level, size and timing of the daily heart rate cycle.

```
y(t) = M + A cos(2πt/24 + φ) + e(t)
     = M + βx + γz + e(t),   x = cos(2πt/24),  z = sin(2πt/24)
A = √(β² + γ²)      φ = atan2(−γ, β)      peak time = −φ × 24 / 2π  (mod 24)
```

Heart rate is averaged into 15-minute bins, or 30-minute bins if the strap records less often, and the model is fitted to each day by least squares. `M`, `β` and `γ` are averaged across days, and amplitude and peak time come from those averages. This adapts the published population-mean method, using days in place of people.

Minutes inside a workout and in the following 60 minutes† are excluded from the main result. The result with workouts included is shown next to it.

- **Minimum data†:** a day needs 80% of its bins and no gap over 3 hours; the metric needs 14 such days.
- **Shown:** mean level, amplitude and peak time with intervals, the fitted curve over the observed average day, and the share of the variation of that day that the curve explains. When it is low, the real peaks are elsewhere and the peak time is only the centre of the higher part of the day.
- **Limits:** a single cosine is a rough shape for heart rate. Activity, meals and sleep drive the curve, so it does not measure the body clock. Minute data have correlated residuals, which would make standard intervals too narrow [7]; this is why the bootstrap works on whole days.
- **Interval:** in simulations with moderately similar consecutive days it contains the true value in about 81% of cases with a month of data, 86% with 2 months and 92% with a year.
- **Trips** are left out.
- **Source:** Cornelissen 2014 [7].

### 3.6 Body age (experimental)
How many years some habits add to the calendar age, or take away. The habits and their goals follow the Healthspan feature of WHOOP [18], as far as this export allows.

```
years    = 10 × ln(hazard ratio against the zero value)
body age = calendar age + sum of the years of each habit
```

The factor 10 follows Spiegelhalter: the risk of dying grows by about 10% with each year of age, so a hazard ratio can be read as years.

| Habit | How it is measured here | Link to mortality | Worth zero years |
|---|---|---|---|
| Heart rate asleep | Mean of the nights at home, each as in 3.7 | 1.09 per 10 bpm [10], a straight line from 45 to 90 bpm | 60 bpm for men and 64 for women, the goals of WHOOP [18]. 62 if the sex is not given† |
| Steps and training | Mean of the days with 80%† of the minutes known. A minute of running, cycling, swimming or rowing counts as at least 100 steps, a moderate walk [13], because the strap records few or none in many of these workouts† | 1, 0.60, 0.55 and 0.47 at 3,553, 5,801, 7,842 and 10,901 steps [11] | 8,000, or 6,000 from the age of 60: where the risk starts to level off [11] |
| Strength training | Minutes a week of recorded strength, core and bodyweight workouts, on the same days | 1 at 0 minutes and 0.83 (0.79 to 0.86) at 40; every study took aerobic activity into account [19] | 40 minutes |
| Hours of sleep | Mean time asleep in the nights at home, without naps | 1.29 (1.09 to 1.52) at 5 hours against 7, measured at the wrist [20] | 7 hours |
| Sleep regularity | The index of 3.1 | 1, 0.80, 0.75, 0.72 and 0.70 at 65.1, 75.6, 81.0, 85.2 and 89.8 points, adjusted for physical activity [12] | Typical: 81.0, the middle group |
| Weight for height | Body mass index, only if both are given | 1.51, 1.13, 1.00, 1.00, 1.07, 1.20, 1.45, 1.94 and 2.76 in the groups that start at 15, 18.5, 20, 22.5, 25, 27.5, 30, 35 and 40, each placed at its middle†, with 1.00 from 20 to 25, adjusted for age and sex [21] | 20 to 25, the groups with the lowest risk |

Between two groups the logarithm of the hazard is interpolated. Beyond the outer groups it stays the same, because the studies say nothing there.

- **Heart rate:** WHOOP measures it asleep, and so does the app. The studies measured it at rest while awake, so the same 10 beats may not be worth exactly the same. The still minutes of the day would be closer to them in name only: they include coffee, work and standing.
- **Goal reached:** shown instead of zero years for strength, sleep and weight, where the studies find no lower risk beyond the goal.
- **Strength above 40 minutes:** nothing more is taken away. In the study the benefit shrinks again and is gone at about 140 minutes, on evidence rated very low, so the app does not follow it back. WHOOP does the same up to 2 hours.
- **Strength without workouts:** if no workout at all was recorded, the habit is left out instead of counting as zero.
- **Sleep above 7 hours:** it changes nothing. A long sleep can be the result of an illness, and WHOOP makes the same choice above 9 hours.
- **Interval:** it combines other days of the same life (bootstrap) with the published intervals of the hazard ratios. Each group is drawn independently, which makes it slightly too wide.
- **Minimum data†:** 14 days with steps, 14 with a night, 14 with heart rate asleep, and a result for sleep regularity. Trips are left out.
- **Shown:** the age with its interval, the parts, and the difference over the previous 28 days. The words "younger" and "older" appear only if the whole interval is on one side of zero.
- **Calendar age:** optional, asked in the settings. `USER` has the birthday but stays closed. Without an age only the difference is shown. Sex, height and weight are optional too, and always come from the user.
- **Limits:** these are differences between groups of people and not effects of changing a habit. The habits overlap, so the sum is probably too large: WHOOP corrects for this with the data of its members, which a single export cannot do. The body mass index cannot tell muscle from fat. The people were mostly older adults. A wrist strap is not a clinical measurement.
- **Not used, although WHOOP does:** time in heart rate zones, which would count the same activity as steps twice; lean body mass, which needs a special scale; and oxygen uptake. Without a test, that one would be estimated from heart rate, weight and age, which are already counted. The error of the estimate, 1.45 MET, is worth about 15 years at the rate at which fitness declines with age.
- **Source of the method:** Spiegelhalter 2016 [9].

### 3.7 Heart rate asleep
Each night next to the usual range of the same person. There is no score and no comparison with others.

- **Value of a night:** mean heart rate of the minutes asleep. It is missing if less than half of the night has heart rate.
- **Usual range:** from the 10th to the 90th percentile of the nights at home, so 8 nights in 10 are inside it†. The same range is computed for every 10 minutes since falling asleep, as long as 14 nights last that long.
- **Lowest point:** the lowest mean of 10 minutes.
- **Stages:** copied from the export. They are estimates of the strap, and Strapsight does not check them.
- **Minimum data†:** 14 nights at home with heart rate.
- **Limits:** the range describes the whole recording, so a slow change over the year makes it wider. It does not say why a night is different.

### 3.8 What moved the nights
Whether heart rate asleep differs after some kinds of day. It is a comparison between the nights of one person and not an experiment, and no published method is claimed for it.

```
rate − median of the 29 days around = a + b₁ workout + b₂ late start + b₃ many steps
```

- **Workout:** the day before the night has a recorded workout.
- **Late start:** falling asleep at least 1 hour† later than the median of the 29 days around.
- **Many steps:** the day before is in the top quarter† of the days for steps.
- **Estimate:** least squares with the three together, because one day can have all of them. The median of the month† around removes seasons and slow changes.
- **Interval:** bootstrap of calendar weeks, as for the other metrics. In simulations with independent nights it contains the true value in about 91 to 94% of cases with 3 months of data, and 95% with 6 months or more.
- **Minimum data†:** 10 nights with and 10 without each kind of day. A kind of day with fewer is left out. Trips are left out.
- **Shown:** "faster" and "calmer" appear only if the whole interval is on one side of zero, otherwise "no clear effect".
- **Limits:** days with a workout can differ in ways the export does not have, such as dinner, alcohol or stress. With three comparisons, one that looks clear by chance is more likely than with one.

### 3.9 Active minutes
Minutes in the last 7 days inside a recorded workout, or with 100 steps or more. A minute that is both counts once.

- **Why 100:** a review of 38 studies gives 100 steps a minute as a rounded value for moderate effort in adults [13].
- **Next to it:** the 150 to 300 minutes of moderate activity a week that the World Health Organization recommends for adults [14], and the weeks that reached 150.
- **Simplification:** a hard minute would count double in the recommendation. Here every minute counts once, so the total can be too low. A gentle workout also counts in full, so it can be too high.
- **Not used:** heart rate zones. No source for their limits could be checked, and they need an estimated maximum heart rate.
- **Minimum data†:** 5 days with 80% of the minutes known in the last 7. Weeks are counted back from the last day, trips included.

### 3.10 Workouts
Each workout as it was recorded, next to the other ones of the same type.

- **Values of a workout:** length, mean and highest minute of heart rate, missing if half of it has no heart rate. The curve goes from 5 minutes before to 10 after.
- **Usual range:** from the 10th to the 90th percentile of the mean heart rate, for each type with 10 workouts† of at least 10 minutes†. Trips are included.
- **Type:** the export has a number and not a name. From 50 on, the numbers are the ones in the documentation of Zepp [17]; the owner of the export examined confirmed the ones found in it. Below 50 they differ from it, so only the ones used by two other programs are named: [zepp-fit-extractor](https://github.com/H3llK33p3r/zepp-fit-extractor) and [Mi-Fit-and-Zepp-workout-exporter](https://github.com/rolandsz/Mi-Fit-and-Zepp-workout-exporter). Two names are known only from that owner: 16, bodyweight exercises, which one of the programs calls "other", and 223, an activity detected without starting it. Any other number is shown as it is.
- **Fall after the end:** the higher of the last two minutes, minus the value 2 minutes after the end. It is shown for each workout, without a range or a trend.
- **Why no trend:** heart rate recovery is measured from the peak of a maximal test in a laboratory [15], and wrist sensors see the fall late [16]. In the real export examined, workouts of the same type differ by much more than any change over time, and one says nothing about the next.
- **Habit:** workouts per week from Monday to Sunday, only in whole weeks: the median, the weeks with at least one and the longest run of them. Workouts that were not recorded are unknown, so these are minimums.
- **Not used:** pace and distance, which are nearly always missing, calories, which are an estimate that cannot be checked, and training load.

### 3.11 Recap
Counts and records, not estimates: heart beats and steps recorded, workouts and their hours, the sport with most workouts, the longest night, the night that began latest, the one that ended earliest and the one with the lowest mean heart rate of 10 minutes. Activities that the strap detected by itself have no sport and are left out of that count. Body age is not here, because it is an estimate. Beats are counted only while the strap records, so the real number is higher. Steps taken while the time zone is not known are left out. The interface turns steps into a distance with 70 cm a step†, and says so.

### 3.12 Not calculable
Each metric returns either a result or a reason, for example "9 of 14 valid days". The interface shows that reason in place of the number.

## 4. Screens

1. **Year.** Every night as a ray of a wheel, then each metric in plain words with its chart. The range, the method and the limits are one tap away. The order of the parts can be changed, is kept in the browser and can be restored in one tap. The demo starts here.
2. **Night.** One night at a time: heart rate over the usual range, stages, every night on one chart, and what moved them. A night can be chosen on the wheel, on that chart, by date or one by one.
3. **Workouts.** One workout at a time: heart rate, its fall after the end, and every workout of the same type on one chart. Below, a calendar of all of them.
4. **Sleep.** Regularity, social jet lag and sleep debt, below a chart of every night.
5. **Heart rate.** Daily rhythm with and without workouts.
6. **Body.** The body age, its parts and the daily rhythm of the heart.
7. **Recap.** Counts and records of the recording, one poster each.
8. **Data quality.** Period covered, hours with data per day, date shift found, trips with their time difference from home, incomplete days and why. A clock change at home is not a trip.
9. **Your export.** Private mode starts here: file, password, home time zone and free days. The demo explains why it cannot receive files.
10. **Methods.** Formulas, sources, limits, and the path the data take.

A line at the top says when the report shows the invented person. For an open export there is no line: "Your export" in the bar at the top says whether it is saved, and closes or deletes it. The browser keeps the file and its password in memory until the export is closed or the page is left. The version inside the browser can also keep one export between visits, only if asked: the columns that the analysis reads, the last report and the settings, without the password and the profile. It then opens by itself, and can be deleted on the same page.

A settings panel holds home time zone, free days, sleep target, age and period. Each metric card shows the value, interval, days used, days excluded and main limit. The interface formats and draws; it never computes a metric.

The words follow the range of the result: the title says that free days move the night only if the whole interval is on one side of zero. No value is called good or bad.

On the Sleep page, the chart of the nights is one picture with three readings: every night for regularity, the middle of each night for social jet lag, the last 14 days for sleep debt.

Color is never the only sign. Free days also have their own row next to the chart and a different shape. The small charts have a table, and the chart of the nights can be read with the arrow keys. On a touch screen, a tap on any chart shows the values of that point. The colors were checked for the common kinds of color blindness on the dark background, the only one.

## 5. Architecture

```
strapsight/
  src/strapsight/
    ingest/        find and parse files, date shift, time zones
    timeline.py    minute states, nights
    quality.py     data quality report
    metrics/       one module per metric, plus the shared bootstrap
    synthetic/     synthetic export generator
    report.py      runs everything and returns one result object
    api/           FastAPI layer, and the same answers without a server
  tests/
  web/             React + TypeScript
    browser/       build and check of the version without a server
  docs/            methods, privacy, decisions
  .github/workflows/
  Dockerfile  compose.yaml  pyproject.toml  uv.lock
```

- The analysis package does not depend on the API and can be used from a notebook.
- One container serves both the API and the built interface. Python 3.14, pandas, NumPy and pyzipper.
- `compose.yaml` has one service per mode. `docker compose up` starts the demo; private mode must be named.

The interface has two backends with the same answers: the server, and Python in a web worker (`npm run build:browser`). The second is made of plain files that any web host can serve, and works like private mode. It can be installed on a phone: a service worker keeps a copy of the app, and a new version takes over when the app is next opened. The build also stores the demo report for the default settings, because inventing a year of data on a phone is slow.

| Endpoint | Demo | Private |
|---|---|---|
| `GET /api/config` | Active mode | Active mode |
| `POST /api/demo` | Report on synthetic data | Report on synthetic data |
| `POST /api/analyses` | Not registered | Report on the uploaded ZIP |

The demo accepts the same preferences as a real analysis. They travel in the body of the request, because addresses often end up in logs and browser history.

Private mode needs an explicit setting. If it is missing or invalid, the app starts in demo mode.

### Privacy guarantees, each covered by a test
- The upload is processed in memory. The server stores nothing; changing a setting sends the file again from the browser. The container has a read-only file system.
- The version inside the browser stores an export only if asked, on the device, without the password and the profile, and deletes it completely.
- The ZIP password is used once to open the file. It is never stored or logged.
- The app is published on `127.0.0.1` only and rejects requests for other host names.
- The page loads nothing from other servers, enforced by a Content Security Policy.
- Unexpected errors are logged only by type and place in the code, because their text can quote the data.
- Logs and errors contain no values, file names, settings, passwords or user IDs.
- Uploads are limited to 50 MB, and each table inside to 200 MB. Only the expected files are read, and nothing is extracted to disk.

These guarantees cover the app, not the computer or browser it runs on.

## 6. Synthetic data

The generator starts from invented parameters and a fixed seed. It writes files with the same structure and defects as a real export: byte order mark, escaped quotes, mixed time zones, the one-day shift, the wrong `hr` column, nights across midnight, `24:xx` rows, gaps, and one trip across time zones. Known true values let the tests check what the metrics recover.

The person in the demo has a full year of data and a less regular heart rate: it jumps after waking up and during walks to work. A single wave does not describe such a day well, and the demo should show that limit. It trains with three types of workout on irregular days, with a pause of three weeks, and heart rate follows the effort with a delay. The heart also beats faster in the nights after a workout and in those that start late, by amounts the tests know.

## 7. Key tests

| Area | Check |
|---|---|
| Date shift | Finds shifts of 0 and +1 days; refuses when files do not match |
| Time zones | Recovers the offsets of a simulated trip; marks the transition as unknown |
| Regularity | Identical days give 100; alternating 24 h asleep and awake gives −100; equals the published formula on complete data; evening gaps do not bias it beyond a stated tolerance |
| Social jet lag | Recovers a known shift; handles midpoints on both sides of midnight |
| Sleep debt | Missing nights are never counted as zero |
| Heart rate | Recovers known level, amplitude and peak time, including peaks near midnight |
| What moved the nights | Recovers known differences, also when the kinds of day overlap; finds none where there is none |
| Workouts | Recovers type, length and the fall of heart rate; no numbers without enough heart rate |
| Active minutes | A minute counts once; weeks with too few days are left out |
| Intervals | Cover the true value at roughly the stated rate in simulation |
| Modes | Demo rejects uploads at the API level; a wrong configuration starts the demo |

## 8. References

1. Phillips AJK et al. (2017). Irregular sleep/wake patterns are associated with poorer academic performance and delayed circadian and sleep/wake timing. *Scientific Reports*. PMC5468315. Formula checked in the full text.
2. Wittmann M et al. (2006). Social jetlag: misalignment of biological and social time. *Chronobiology International*. doi:10.1080/07420520500545979. Abstract only.
3. Roenneberg T et al. (2019). Chronotype and social jetlag: a (self-)critical review. *Biology* 8(3):54. doi:10.3390/biology8030054. Formula checked in the article.
4. Kitamura S et al. (2016). Estimating individual optimal sleep duration and potential sleep debt. *Scientific Reports*. doi:10.1038/srep35812. Abstract only.
5. Van Dongen HPA et al. (2003). The cumulative cost of additional wakefulness. *Sleep*. doi:10.1093/sleep/26.2.117. Abstract only.
6. Watson NF et al. (2015). Recommended amount of sleep for a healthy adult. *Sleep* 38(6):843-844. doi:10.5665/sleep.4716. Checked in the full text.
7. Cornelissen G (2014). Cosinor-based rhythmometry. *Theoretical Biology and Medical Modelling*. doi:10.1186/1742-4682-11-16. Formula checked in the full text.
8. Fischer D et al. (2017). Chronotypes in the US: influence of age and sex. *PLoS ONE* 12(6):e0178782. doi:10.1371/journal.pone.0178782. Values checked in the full text.
9. Spiegelhalter D (2016). How old are you, really? Communicating chronic risk through "effective age" of your body and organs. *BMC Medical Informatics and Decision Making*. doi:10.1186/s12911-016-0342-z. Checked in the full text.
10. Zhang D et al. (2016). Resting heart rate and all-cause and cardiovascular mortality in the general population: a meta-analysis. *CMAJ*. doi:10.1503/cmaj.150535. Abstract only.
11. Paluch AE et al. (2022). Daily steps and all-cause mortality: a meta-analysis of 15 international cohorts. *Lancet Public Health*. doi:10.1016/S2468-2667(21)00302-9. Abstract only.
12. Windred DP et al. (2024). Sleep regularity is a stronger predictor of mortality risk than sleep duration: a prospective cohort study. *Sleep*. doi:10.1093/sleep/zsad253. Tables 1 and 2 checked in the full text.
13. Tudor-Locke C et al. (2018). How fast is fast enough? Walking cadence (steps/min) as a practical estimate of intensity in adults: a narrative review. *British Journal of Sports Medicine*. doi:10.1136/bjsports-2017-097628. Abstract only.
14. Bull FC et al. (2020). World Health Organization 2020 guidelines on physical activity and sedentary behaviour. *British Journal of Sports Medicine*. doi:10.1136/bjsports-2020-102955. Checked in the full text.
15. Cole CR et al. (1999). Heart-rate recovery immediately after exercise as a predictor of mortality. *New England Journal of Medicine*. doi:10.1056/NEJM199910283411804. Abstract only.
16. Bretonneau Q et al. (2024). Accuracy of heart-rate-recovery parameters assessed from a wrist-worn photoplethysmography monitor (Polar Unite). *International Journal of Sports Physiology and Performance*. doi:10.1123/ijspp.2023-0120. Abstract only.
17. Zepp Health. Workout Extension, appendix with the workout type values. *Zepp OS developers documentation*. https://docs.zepp.com/docs/guides/workout-extension/quick-start/. Checked on the page.
18. WHOOP (2025). Advancing personalized longevity insights with wearable data: the WHOOP Healthspan feature. White paper, read from a [copy](https://bengreenfieldlife.com/wp-content/uploads/2025/09/WHOOP_2025_White_Paper_Healthspan.pdf.pdf). It gives goals but not the hazard ratios behind them.
19. Momma H et al. (2022). Muscle-strengthening activities are associated with lower risk and mortality in major non-communicable diseases. *British Journal of Sports Medicine*. doi:10.1136/bjsports-2021-105061. Checked in the full text.
20. Saint-Maurice PF et al. (2024). Associations between actigraphy-measured sleep duration, continuity, and timing with mortality in the UK Biobank. *Sleep*. doi:10.1093/sleep/zsad312. Abstract only.
21. Global BMI Mortality Collaboration (2016). Body-mass index and all-cause mortality. *Lancet*. doi:10.1016/S0140-6736(16)30175-1. Checked in the full text.
