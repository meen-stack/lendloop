"use client";

import { FormEvent, useState } from "react";
import { useMutation } from "convex/react";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { errorText, localToday, range } from "@/lib/format";

export function BorrowForm({
  toolId,
  booked,
  onDone,
}: {
  toolId: Id<"tools">;
  booked: { startDate: string; endDate: string }[];
  onDone: (sent: boolean) => void;
}) {
  const request = useMutation(api.loans.request);
  const [start, setStart] = useState(localToday());
  const [end, setEnd] = useState(localToday(2));
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await request({ toolId, startDate: start, endDate: end });
      onDone(true);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="dlg" style={{ padding: 0 }}>
      <div className="split">
        <div className="field">
          <label htmlFor="from">From</label>
          <input id="from" type="date" required min={localToday()} value={start}
            onChange={(e) => { setStart(e.target.value); if (e.target.value > end) setEnd(e.target.value); }} />
        </div>
        <div className="field">
          <label htmlFor="to">Back by</label>
          <input id="to" type="date" required min={start} value={end} onChange={(e) => setEnd(e.target.value)} />
        </div>
      </div>
      {booked.length > 0 && (
        <p className="hint">Already booked: {booked.map((b) => range(b.startDate, b.endDate)).join(", ")}</p>
      )}
      <p className="hint">Up to 30 days. The lender gets a note and answers here.</p>
      {error && <p className="err" role="alert">{error}</p>}
      <footer>
        <button type="button" className="btn ghost" onClick={() => onDone(false)}>Cancel</button>
        <button className="btn" disabled={busy}>Send request</button>
      </footer>
    </form>
  );
}
