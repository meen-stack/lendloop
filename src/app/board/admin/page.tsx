"use client";

import { useToday } from "@/lib/useToday";
import { useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { ShieldCheck } from "lucide-react";
import { api } from "../../../../convex/_generated/api";
import type { Id } from "../../../../convex/_generated/dataModel";
import { Empty, Skeletons } from "@/components/Bits";
import { LoanRow } from "@/components/LoanRow";
import { ago, errorText } from "@/lib/format";

export default function Admin() {
  const me = useQuery(api.users.me);
  const isAdmin = me?.role === "admin";
  const loans = useQuery(api.admin.allLoans, isAdmin ? {} : "skip");
  const lenders = useQuery(api.admin.lenders, isAdmin ? {} : "skip");
  const health = useQuery(api.admin.automationHealth, isAdmin ? {} : "skip");
  const trust = useMutation(api.admin.setTrustedLender);
  const remove = useMutation(api.tools.remove);
  const [error, setError] = useState("");

  if (me === undefined) return <Skeletons n={3} />;
  if (!isAdmin) return <Empty icon={<ShieldCheck size={22} />}>This page is for admins.</Empty>;

  async function run(fn: () => Promise<unknown>) {
    setError("");
    try {
      await fn();
    } catch (e) {
      setError(errorText(e));
    }
  }

  return (
    <>
      <div className="page-head"><h1>Admin</h1></div>
      {error && <p className="err" role="alert" style={{ marginBottom: 16 }}>{error}</p>}
      <div className="grid2">
        <section>
          <p className="mono" style={{ marginBottom: 12 }}>Every loan</p>
          {loans === undefined ? (
            <Skeletons n={2} />
          ) : loans.length === 0 ? (
            <Empty icon={<ShieldCheck size={22} />}>No loans yet.</Empty>
          ) : (
            <div className="rows">
              {loans.map((l) => (
                <LoanRow key={l._id} side="admin"
                  loan={{ ...l, tool: { name: l.tool.removed ? `${l.tool.name} (removed)` : l.tool.name, category: "" }, lender: { firstName: l.lender.firstName } }} />
              ))}
            </div>
          )}
        </section>
        <aside className="stack">
          <div className="panel">
            <h2>Lenders <span className="mono">Trusted</span></h2>
            <div className="list">
              {lenders?.length === 0 && <div className="none">No one is lending yet.</div>}
              {lenders?.map((u) => (
                <div key={u._id}>
                  <span>{u.name}<small>{u.listings} listed</small></span>
                  <button role="switch" aria-checked={u.trustedLender} aria-label={`Trusted lender: ${u.name}`} className="switch"
                    onClick={() => run(() => trust({ userId: u._id, trusted: !u.trustedLender }))} />
                </div>
              ))}
            </div>
          </div>
          <div className="panel">
            <h2>Automation</h2>
            <div className="list">
              {health?.length === 0 && <div className="none">All runs healthy.</div>}
              {health?.map((e) => (
                <div key={e._id}>
                  <span>{e.summary}<small>{e.status} · {e.lastError ?? "no detail"} · {ago(e.at)}</small></span>
                </div>
              ))}
            </div>
          </div>
          <RemoveListing onRemove={(id) => run(() => remove({ toolId: id }))} />
        </aside>
      </div>
    </>
  );
}

function RemoveListing({ onRemove }: { onRemove: (id: Id<"tools">) => void }) {
  const today = useToday();
  const tools = useQuery(api.tools.browse, today ? { today } : "skip");
  return (
    <div className="panel">
      <h2>Listings</h2>
      <div className="list">
        {tools?.length === 0 && <div className="none">Nothing listed.</div>}
        {tools?.map((t) => (
          <div key={t._id}>
            <span>{t.name}<small>{t.lender.firstName}</small></span>
            <button className="btn sm danger" onClick={() => confirm(`Remove ${t.name} from LendLoop?`) && onRemove(t._id)}>Remove</button>
          </div>
        ))}
      </div>
    </div>
  );
}
