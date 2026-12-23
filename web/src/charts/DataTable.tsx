/** The numbers behind a chart, for those who cannot or do not want to read it. */
export function DataTable({ head, rows }: { head: string[]; rows: string[][] }) {
  return (
    <details>
      <summary>Show as a table</summary>
      <div className="scroll">
        <table>
          <thead>
            <tr>
              {head.map((cell) => (
                <th key={cell}>{cell}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row[0]}>
                {row.map((cell, index) => (
                  <td key={head[index]}>{cell}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}
