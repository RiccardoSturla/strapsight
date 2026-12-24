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

[Metrics](metrics.md) explains each one: the calculation, the reasons for the choices, the data it needs, its limits and its sources.

- Each metric returns either a result or a reason, for example "9 of 14 valid days". The interface shows that reason in place of the number.
- Thresholds marked † there and in this document are design choices of this project, not values from the literature. They are named constants in the code.
- Intervals come from a moving block bootstrap and cover the variation between days, not the errors of the strap.
- Trips are left out of the results that describe usual habits, and shown separately in charts.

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
  docs/            metrics, privacy, decisions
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
