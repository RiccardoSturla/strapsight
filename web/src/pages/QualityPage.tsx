import { nearest, Plot } from "../charts/Plot";
import { DAY, duration, formatDate, monthStarts, signed, thin, toTime } from "../format";
import type { Report } from "../types";

export function QualityPage({ report }: { report: Report }) {
  const { quality } = report;
  const days = quality.days.map((day) => ({ ...day, time: toTime(day.date) }));
  const trips = quality.zones.filter((zone) => zone.away);
  const incomplete = days.filter((day) => day.problem);
  const [first, last] = [days[0]?.time ?? 0, days.at(-1)?.time ?? 0];
  const { date_shift: shift, recording_interval: interval } = quality;

  return (
    <>
      <div className="wrap lead">
        <h1>
          {days.length - incomplete.length} of {days.length} days have enough data
        </h1>
        <ul className="legend">
          <li className="complete">Complete</li>
          <li className="incomplete">Incomplete, under 80% of the day</li>
        </ul>
      </div>
      <div className="band">
        <figure className="wrap padded">
          <figcaption>Hours of the day with data</figcaption>
          <Plot
            label="Bar chart of the hours with data on each day"
            height={220}
            x={[first, last + DAY]}
            y={[0, 24]}
            xTicks={thin(monthStarts(first, last), 6)}
            yTicks={[0, 12, 24]}
            formatX={(time) => formatDate(time, "month")}
            formatY={(hours) => `${hours} h`}
            describe={(time) => {
              const day = nearest(days, time - DAY / 2, (item) => item.time);
              if (!day) return null;
              return {
                x: day.time + DAY / 2,
                text: (
                  <>
                    <b>{duration(day.known * 24)}</b>
                    <br />
                    {formatDate(day.time)}
                  </>
                ),
              };
            }}
          >
            {(x, y) =>
              days.map((day) => (
                <rect
                  key={day.date}
                  className={day.problem ? "incomplete" : "complete"}
                  x={x(day.time)}
                  width={Math.max(0.8, x(DAY) - x(0) - 0.6)}
                  y={y(day.known * 24)}
                  height={y(0) - y(day.known * 24)}
                />
              ))
            }
          </Plot>
        </figure>
      </div>
      <div className="wrap">
        <dl className="numbers">
          <div>
            <dt>Nights recorded</dt>
            <dd>{report.nights.length}</dd>
            <dd className="range">{quality.unplaced_nights} left out for an unclear time zone</dd>
          </div>
          <div>
            <dt>False sleep removed</dt>
            <dd>{quality.unworn_episodes}</dd>
            <dd className="range">Recorded while the strap was not worn</dd>
          </div>
          <div>
            <dt>Sleep dates corrected by</dt>
            <dd>
              {shift.days} {shift.days === 1 ? "day" : "days"}
            </dd>
            <dd className="range">
              {shift.matching_nights} of {shift.compared_nights} nights then match exactly
            </dd>
          </div>
          <div>
            <dt>Heart rate recorded</dt>
            <dd>{interval === 1 ? "Every minute" : `Every ${interval} minutes`}</dd>
          </div>
        </dl>
        <div className="detail">
          <section>
            <h2>Trips</h2>
            <p className="soft">
              Nights in another time zone. All the others are at home, where summer and winter time
              are followed automatically.
            </p>
            {trips.length === 0 ? (
              <p>None found.</p>
            ) : (
              <table>
                <thead>
                  <tr>
                    <th>From</th>
                    <th>To</th>
                    <th>Nights</th>
                    <th>Local time</th>
                  </tr>
                </thead>
                <tbody>
                  {trips.map((trip) => (
                    <tr key={trip.first_night}>
                      <td>{formatDate(toTime(trip.first_night))}</td>
                      <td>{formatDate(toTime(trip.last_night))}</td>
                      <td>{trip.nights}</td>
                      <td>{signed(trip.from_home / 60, "ahead of home", "behind home")}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
          <section>
            <h2>Incomplete days</h2>
            {incomplete.length === 0 ? (
              <p>None.</p>
            ) : (
              <div className="scroll">
                <table>
                  <thead>
                    <tr>
                      <th>Day</th>
                      <th>With data</th>
                      <th>Likely reason</th>
                    </tr>
                  </thead>
                  <tbody>
                    {incomplete.map((day) => (
                      <tr key={day.date}>
                        <td>{formatDate(day.time)}</td>
                        <td>{duration(day.known * 24)}</td>
                        <td className="sentence">{day.problem}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      </div>
    </>
  );
}
