import type { ReactNode } from "react";

interface Method {
  name: string;
  formula: string;
  text: ReactNode;
  needs: string;
  sources: number[];
}

const METHODS: Method[] = [
  {
    name: "Sleep regularity",
    formula: "SRI = 200 × (p − ½)",
    text: "p is the share of minute pairs, 24 hours apart, with the same state: asleep or awake. It is computed for each minute of the day and then averaged, because the strap is often charged at the same time of day and those hours would otherwise weigh less.",
    needs: "14 pairs of days with at least 80% of the minutes known.",
    sources: [1],
  },
  {
    name: "Social jet lag",
    formula: "SJL = MSF − MSW",
    text: "The average middle of the night before free days, minus the one before workdays, in local time. A night belongs to the day on which it ends.",
    needs: "8 nights before free days and 20 before workdays.",
    sources: [2, 3],
  },
  {
    name: "Heart rate asleep",
    formula: "usual range = 10th to 90th percentile of your nights",
    text: "The mean heart rate of every night while asleep, compared only with your own nights at home. The band on the Night page is the same range for each 10 minutes since falling asleep. The lowest point is the lowest mean of 10 minutes. The stages come from the strap as they are.",
    needs: "14 nights with heart rate for at least half of the night.",
    sources: [],
  },
  {
    name: "What moved your nights",
    formula: "heart rate asleep − its monthly median = a + Σ b × kind of day",
    text: "Your own nights are compared with each other: after a workout, after falling asleep at least an hour later than the median of the month around, and after a day in your top quarter for steps. The three are estimated together with least squares. It is our own comparison and not an experiment, so it shows what goes together and not what causes it.",
    needs: "10 nights with and 10 without each kind of day, at home.",
    sources: [],
  },
  {
    name: "Workouts",
    formula: "usual range = 10th to 90th percentile of your workouts of the same type",
    text: "The average heart rate of a workout is compared only with your own workouts of the same type. The export gives each sport a number. The names come from the documentation of Zepp, and for the smallest numbers from other programs that read the same data. The fall of heart rate is the highest of the last two minutes minus the value 2 minutes after the end. Studies measure it after a maximal test in a laboratory, and a wrist sensor sees it late, so here it is a fact about one workout and not a sign of fitness.",
    needs:
      "10 workouts of one type, of at least 10 minutes and with heart rate for half of the time.",
    sources: [15, 16, 17],
  },
  {
    name: "Active minutes",
    formula: "minutes of workout, or with 100 steps or more, in 7 days",
    text: "A review of 38 studies gives 100 steps a minute as a rounded value for moderate effort in adults. The World Health Organization recommends 150 to 300 moderate minutes a week. Hard minutes would count double, but here every minute counts once.",
    needs: "5 days with 80% of the minutes known, in the last 7.",
    sources: [13, 14],
  },
  {
    name: "Body age, experimental",
    formula: "body age = your age + 10 × Σ ln(hazard ratio)",
    text: "The risk of dying grows by about 10% with each year of age, so a published link between a habit and mortality can be read as years. The habits and their goals follow WHOOP, where it can be done with this export. They are heart rate asleep (9% more risk for 10 beats more, goal 60 for men, 64 for women and 62 if the sex is not given), steps (goal 8,000 a day, or 6,000 from the age of 60), strength training (goal 40 minutes a week, and more takes nothing away), hours of sleep (goal 7, and more changes nothing), sleep regularity (typical value 81) and the body mass index (goal 20 to 25). A minute of running, cycling or swimming counts as at least 100 steps. The range includes the uncertainty of the studies. The habits overlap, so the sum is probably too large, and it describes groups of people rather than you.",
    needs:
      "14 days with steps, with a night and with heart rate asleep, and the needs of sleep regularity. Strength needs recorded workouts, and the body mass index your height and weight.",
    sources: [9, 10, 11, 12, 13, 18, 19, 20, 21],
  },
  {
    name: "Chronotype",
    formula: "MSF = mean middle of sleep on free days",
    text: "It is compared with 53,689 people in the United States: a quarter of them are earlier than 02:24 and a quarter later than 04:15. The average is 03:26, and the study calls anything after 06:00 very late. The five birds are our names for the groups between these values.",
    needs: "8 nights before free days.",
    sources: [8],
  },
  {
    name: "Sleep debt",
    formula: "debt = (target − mean sleep per day) × valid days",
    text: "Over the last 14 days, naps included. Longer nights make up for shorter ones, which is an assumption. No original paper defines this sum, so it is a simple indicator and not a validated measure. Sleep needs differ between people, and the recommendation for adults is 7 hours or more.",
    needs: "11 of the 14 days with a recorded night.",
    sources: [4, 5, 6],
  },
  {
    name: "Daily heart rate rhythm",
    formula: "y(t) = M + A cos(2πt/24 + φ)",
    text: "A wave of 24 hours is fitted to each day and then averaged. Workouts and the hour after them are left out of the main result. The published method averages people; here it averages days.",
    needs: "14 days with 80% of the day recorded and no gap over 3 hours.",
    sources: [7],
  },
];

const SOURCES: [string, string][] = [
  [
    "Phillips et al., 2017. Irregular sleep/wake patterns are associated with poorer academic performance and delayed circadian and sleep/wake timing. Scientific Reports.",
    "https://pmc.ncbi.nlm.nih.gov/articles/PMC5468315/",
  ],
  [
    "Wittmann et al., 2006. Social jetlag: misalignment of biological and social time. Chronobiology International.",
    "https://doi.org/10.1080/07420520500545979",
  ],
  [
    "Roenneberg et al., 2019. Chronotype and social jetlag: a (self-)critical review. Biology.",
    "https://doi.org/10.3390/biology8030054",
  ],
  [
    "Kitamura et al., 2016. Estimating individual optimal sleep duration and potential sleep debt. Scientific Reports.",
    "https://doi.org/10.1038/srep35812",
  ],
  [
    "Van Dongen et al., 2003. The cumulative cost of additional wakefulness. Sleep.",
    "https://doi.org/10.1093/sleep/26.2.117",
  ],
  [
    "Watson et al., 2015. Recommended amount of sleep for a healthy adult. Sleep.",
    "https://doi.org/10.5665/sleep.4716",
  ],
  [
    "Cornelissen, 2014. Cosinor-based rhythmometry. Theoretical Biology and Medical Modelling.",
    "https://doi.org/10.1186/1742-4682-11-16",
  ],
  [
    "Fischer et al., 2017. Chronotypes in the US: influence of age and sex. PLoS ONE.",
    "https://doi.org/10.1371/journal.pone.0178782",
  ],
  [
    "Spiegelhalter, 2016. How old are you, really? Communicating chronic risk through effective age. BMC Medical Informatics and Decision Making.",
    "https://doi.org/10.1186/s12911-016-0342-z",
  ],
  [
    "Zhang et al., 2016. Resting heart rate and all-cause and cardiovascular mortality in the general population. CMAJ.",
    "https://doi.org/10.1503/cmaj.150535",
  ],
  [
    "Paluch et al., 2022. Daily steps and all-cause mortality. Lancet Public Health.",
    "https://doi.org/10.1016/S2468-2667(21)00302-9",
  ],
  [
    "Windred et al., 2024. Sleep regularity is a stronger predictor of mortality risk than sleep duration. Sleep.",
    "https://doi.org/10.1093/sleep/zsad253",
  ],
  [
    "Tudor-Locke et al., 2018. How fast is fast enough? Walking cadence (steps/min) as a practical estimate of intensity in adults. British Journal of Sports Medicine.",
    "https://doi.org/10.1136/bjsports-2017-097628",
  ],
  [
    "Bull et al., 2020. World Health Organization 2020 guidelines on physical activity and sedentary behaviour. British Journal of Sports Medicine.",
    "https://doi.org/10.1136/bjsports-2020-102955",
  ],
  [
    "Cole et al., 1999. Heart-rate recovery immediately after exercise as a predictor of mortality. New England Journal of Medicine.",
    "https://doi.org/10.1056/NEJM199910283411804",
  ],
  [
    "Bretonneau et al., 2024. Accuracy of heart-rate-recovery parameters assessed from a wrist-worn photoplethysmography monitor. International Journal of Sports Physiology and Performance.",
    "https://doi.org/10.1123/ijspp.2023-0120",
  ],
  [
    "Zepp Health. Workout Extension, appendix: workout type values. Zepp OS developers documentation.",
    "https://docs.zepp.com/docs/guides/workout-extension/quick-start/",
  ],
  [
    "WHOOP, 2025. Advancing personalized longevity insights with wearable data: the WHOOP Healthspan feature. White paper.",
    "https://bengreenfieldlife.com/wp-content/uploads/2025/09/WHOOP_2025_White_Paper_Healthspan.pdf.pdf",
  ],
  [
    "Momma et al., 2022. Muscle-strengthening activities are associated with lower risk and mortality in major non-communicable diseases. British Journal of Sports Medicine.",
    "https://doi.org/10.1136/bjsports-2021-105061",
  ],
  [
    "Saint-Maurice et al., 2024. Associations between actigraphy-measured sleep duration, continuity, and timing with mortality in the UK Biobank. Sleep.",
    "https://doi.org/10.1093/sleep/zsad312",
  ],
  [
    "Global BMI Mortality Collaboration, 2016. Body-mass index and all-cause mortality. Lancet.",
    "https://doi.org/10.1016/S0140-6736(16)30175-1",
  ],
];

export function MethodsPage({ inBrowser }: { inBrowser: boolean }) {
  return (
    <div className="wrap methods">
      <h1>How the numbers are made, and where your data go</h1>
      <div className="detail">
        <div className="prose">
          <h2>Your data</h2>
          <p>
            {inBrowser
              ? "Strapsight runs inside your browser, and the export is never sent anywhere. It is read in memory and not stored, unless you choose to keep it on this device. Then the browser saves the data that the analysis needs, without the password and your profile, until you delete them under Your export."
              : "In private mode the export goes from your browser to Strapsight on the same computer. It is read in memory and never written to disk. When you change a setting, the browser sends the file again, because nothing was kept."}
          </p>
          <p>
            Only the files with sleep, heart rate, activity and workouts are read. The password
            opens the file once. File names, values and passwords never appear in the logs, and the
            page loads nothing from other websites.
          </p>
          <p>
            This covers the app. It cannot protect you from other people or programs on your
            {inBrowser ? "device" : "computer"}.
          </p>
          <h2>The reasons</h2>
          <p>
            Why each method was chosen, and what was left out, is explained in{" "}
            <a href="https://github.com/RiccardoSturla/strapsight/blob/main/docs/metrics.md">
              the documentation
            </a>
            .
          </p>
          <h2>The ranges</h2>
          <p>
            Next to a result, "between" gives a 95% range: how much it could change with other days
            of the same life. It comes from drawing whole weeks again, 1,000 times. With only a
            month or two of data the range is too narrow, and it does not include the errors of the
            strap itself.
          </p>
          <h2>Trips</h2>
          <p>
            The time zone of each night comes from the export. Trips are shown on the chart but left
            out of the results, except for sleep debt.
          </p>
          <h2>Not a medical device</h2>
          <p>
            Strapsight describes your recordings. It does not judge your health and cannot replace a
            doctor. It is unofficial and not affiliated with Zepp or Amazfit.
          </p>
        </div>
        <div className="prose">
          {METHODS.map((method) => (
            <section key={method.name}>
              <h2>{method.name}</h2>
              <p className="formula">{method.formula}</p>
              <p>
                {method.text}{" "}
                {method.sources.map((number) => (
                  <a key={number} href={SOURCES[number - 1]?.[1]}>
                    [{number}]
                  </a>
                ))}
              </p>
              <p className="soft">Needs {method.needs}</p>
            </section>
          ))}
          <section>
            <h2>Sources</h2>
            <ol>
              {SOURCES.map(([title, link]) => (
                <li key={link}>
                  <a href={link}>{title}</a>
                </li>
              ))}
            </ol>
          </section>
        </div>
      </div>
    </div>
  );
}
