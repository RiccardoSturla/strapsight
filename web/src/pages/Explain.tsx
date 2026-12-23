/** Shown in place of a result that the data cannot support. */
export function Missing({ reason }: { reason: string }) {
  return (
    <div className="prose">
      <h2>Not enough data for this result</h2>
      <p>Found {reason}.</p>
      <p>
        A longer period, or wearing the strap more often, can help. Showing a number now would be a
        guess.
      </p>
    </div>
  );
}

/** What a metric rests on, what it cannot tell, and where it comes from. */
export function Facts({
  basis,
  limits,
  source,
}: {
  basis?: string;
  limits: string;
  source: string;
}) {
  return (
    <dl>
      {basis && (
        <div>
          <dt>What it is based on</dt>
          <dd>{basis}</dd>
        </div>
      )}
      <div>
        <dt>What it cannot tell</dt>
        <dd>{limits}</dd>
      </div>
      <div>
        <dt>Source</dt>
        <dd>
          {source}. <a href="#methods">Methods</a>
        </dd>
      </div>
    </dl>
  );
}
