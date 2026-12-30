"use client";

import { useState } from "react";
import Link from "next/link";
import { useMutation, useQuery } from "convex/react";
import { Inbox } from "lucide-react";
import { api } from "../../../../convex/_generated/api";
import type { Id } from "../../../../convex/_generated/dataModel";
import { Empty, Skeletons } from "@/components/Bits";
import { LoanRow } from "@/components/LoanRow";
import { errorText } from "@/lib/format";

export default function Requests() {
  const loans = useQuery(api.loans.myRequests);
  const cancel = useMutation(api.loans.cancel);
  const [error, setError] = useState("");

  async function run(loanId: Id<"loans">) {
    setError("");
    try {
      await cancel({ loanId });
    } catch (e) {
      setError(errorText(e));
    }
  }

  return (
    <>
      <div className="page-head"><h1>My requests</h1></div>
      {error && <p className="err" role="alert" style={{ marginBottom: 16 }}>{error}</p>}
      {loans === undefined ? (
        <Skeletons n={3} />
      ) : loans.length === 0 ? (
        <Empty icon={<Inbox size={22} />}>
          <span>You haven&apos;t asked to borrow anything yet.</span>
          <Link className="btn hi" href="/board">Find a tool</Link>
        </Empty>
      ) : (
        <div className="rows">
          {loans.map((l) => (
            <LoanRow key={l._id} loan={l} side="borrower"
              actions={l.status === "pending" && <button className="btn sm ghost" onClick={() => run(l._id)}>Cancel</button>} />
          ))}
        </div>
      )}
    </>
  );
}
