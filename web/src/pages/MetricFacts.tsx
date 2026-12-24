import type { ActiveWeek, Chronotype, Regularity, Rhythm, SleepDebt, SocialJetLag } from "../types";
import { Facts } from "./Explain";

export const RegularityFacts = ({ result }: { result: Regularity }) => (
  <Facts
    basis={`${result.day_pairs} pairs of consecutive days, trips left out.`}
    limits="Hours when the strap is off count as unknown, never as awake. The score describes your schedule, not your health."
    source="Phillips et al., 2017"
  />
);

export function JetLagFacts({ result }: { result: SocialJetLag }) {
  const free = result.nights.filter((night) => night.free).length;
  return (
    <Facts
      basis={`${free} nights before free days and ${result.nights.length - free} before workdays, trips left out.`}
      limits="The strap does not know if an alarm clock woke you. Part of the difference can be catching up on sleep. With rotating shifts the result means little."
      source="Wittmann et al., 2006; Roenneberg et al., 2019"
    />
  );
}

export const ChronotypeFacts = ({ result }: { result: Chronotype }) => (
  <Facts
    basis={`${result.nights} nights before free days, trips left out.`}
    limits="Whether an alarm clock woke you, or how old you are: young adults tend to be later. The study asked people in the United States about one weekend night each. The birds are our names for its groups."
    source="Fischer et al., 2017"
  />
);

export const ActivityFacts = ({ result }: { result: ActiveWeek }) => (
  <Facts
    basis={`${result.known_weeks} weeks with at least 5 complete days. A minute is active during a workout, or with 100 steps or more. Trips are included.`}
    limits="Effort without steps outside a recorded workout, such as cycling to work. Every workout minute counts as moderate, also the hard ones, which the recommendation counts double."
    source="Tudor-Locke et al., 2018; Bull et al., 2020"
  />
);

export const DebtFacts = ({ result }: { result: SleepDebt }) => (
  <Facts
    basis={`${result.valid_days} of the last 14 days have a recorded night. Missing nights are left out, not counted as zero.`}
    limits="How much sleep you need. This is a simple sum, not a validated measure."
    source="No original paper defines this sum. The 14 days follow Van Dongen et al., 2003"
  />
);

export const RhythmFacts = ({ result }: { result?: Rhythm }) => (
  <Facts
    basis={result && `${result.days} days, trips and workouts left out.`}
    limits="Meals, movement and sleep all shape this curve, so it does not measure your body clock."
    source="Cornelissen, 2014"
  />
);
