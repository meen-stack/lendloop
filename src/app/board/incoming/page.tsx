"use client";

import { useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { Inbox } from "lucide-react";
import { api } from "../../../../convex/_generated/api";
import type { Id } from "../../../../convex/_generated/dataModel";
import { Empty, Skeletons } from "@/components/Bits";
import { LoanRow } from "@/components/LoanRow";
import { errorText } from "@/lib/format";

export default function Incoming() {
  const loans = useQuery(api.loans.incoming);
  const decide = useMutation(api.loans.decide);
  const returned = useMutation(api.loans.markReturned);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");

  async function run(id: Id<"loans">, fn: () => Promise<unknown>) {
    setBusy(id);
    setError("");
    try {
      await fn();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(null);
    }
  }

  return (
    <>
      <div className="page-head"><h1>Incoming requests</h1></div>
      {error && <p className="err" role="alert" style={{ marginBottom: 16 }}>{error}</p>}
      {loans === undefined ? (
        <Skeletons n={3} />
      ) : loans.length === 0 ? (
        <Empty icon={<Inbox size={22} />}>No one has asked yet. Requests for your tools land here.</Empty>
      ) : (
        <div className="rows">
          {loans.map((l) => (
            <LoanRow
              key={l._id}
              loan={l}
              side="lender"
              actions={
                l.status === "pending" ? (
                  <>
                    <button className="btn sm ghost" disabled={busy === l._id}
                      onClick={() => run(l._id, () => decide({ loanId: l._id, decision: "decline" }))}>Decline</button>
                    <button className="btn sm" disabled={busy === l._id}
                      onClick={() => run(l._id, () => decide({ loanId: l._id, decision: "approve" }))}>Approve</button>
                  </>
                ) : l.status === "approved" ? (
                  <button className="btn sm hi" disabled={busy === l._id}
                    onClick={() => run(l._id, () => returned({ loanId: l._id }))}>Mark returned</button>
                ) : null
              }
            />
          ))}
        </div>
      )}
    </>
  );
}
