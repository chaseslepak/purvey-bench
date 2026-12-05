"use client";

import Link from "next/link";
import { useActionState } from "react";
import { runImport, type ImportState } from "./actions";

export function ImportForm({ example }: { example: string }) {
  const [state, action, pending] = useActionState<ImportState, FormData>(runImport, undefined);
  return (
    <div className="bench-stack">
      <form action={action} className="bench-stack">
        <label className="bench-label" htmlFor="spec">Broker specs (JSON: one object, or an array of up to 50)</label>
        <textarea id="spec" name="spec" className="bench-input" rows={22} required placeholder={example} style={{ fontFamily: "ui-monospace, Menlo, monospace", fontSize: 13 }} />
        <div><button type="submit" className="button w-button" disabled={pending}>{pending ? "Importing…" : "Import as unclaimed profiles"}</button></div>
      </form>
      {state?.error && <p className="bench-notice is-error" role="alert" style={{ margin: 0 }}>{state.error}</p>}
      {state?.results && (
        <div className="bench-table-wrap" role="status">
          <table className="bench-table">
            <thead><tr><th scope="col">Brokerage</th><th scope="col">Result</th><th scope="col">Notes</th></tr></thead>
            <tbody>
              {state.results.map((r, i) => (
                <tr key={`${r.name}-${i}`}>
                  <td>{r.slug ? <Link className="bench-link" href={`/brokers/${r.slug}`} target="_blank">{r.name}</Link> : r.name}</td>
                  <td>{r.status}</td>
                  <td className="bench-small">{r.note}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
