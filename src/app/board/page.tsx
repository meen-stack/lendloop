"use client";

import { useToday } from "@/lib/useToday";
import { useState } from "react";
import { useQuery } from "convex/react";
import { Search } from "lucide-react";
import { api } from "../../../convex/_generated/api";
import type { Doc } from "../../../convex/_generated/dataModel";
import { BorrowForm } from "@/components/BorrowForm";
import { Dialog, Empty, Skeletons, Stamp, Trusted } from "@/components/Bits";
import { CATEGORIES, CATEGORY_LABEL, CONDITION_LABEL } from "@/lib/format";

type Category = Doc<"tools">["category"];

export default function Browse() {
  const [category, setCategory] = useState<Category | undefined>();
  const [onlyFree, setOnlyFree] = useState(false);
  const [borrowing, setBorrowing] = useState<{ id: Doc<"tools">["_id"]; name: string; booked: { startDate: string; endDate: string }[] } | null>(null);
  const [sent, setSent] = useState("");
  const today = useToday();
  const tools = useQuery(api.tools.browse, today ? { today, category } : "skip");
  const shown = tools?.filter((t) => !onlyFree || t.availability.state === "available");

  return (
    <>
      <div className="page-head">
        <h1>All tools</h1>
        <label className="hint" style={{ display: "flex", alignItems: "center", gap: 10, cursor: "pointer" }}>
          Free right now
          <button type="button" role="switch" aria-checked={onlyFree} className="switch" onClick={() => setOnlyFree(!onlyFree)} />
        </label>
      </div>
      <div className="chips" role="group" aria-label="Filter by category">
        <button className={`chip ${!category ? "on" : ""}`} onClick={() => setCategory(undefined)}>Everything</button>
        {CATEGORIES.map((c) => (
          <button key={c} className={`chip ${category === c ? "on" : ""}`} onClick={() => setCategory(c as Category)}>
            {CATEGORY_LABEL[c]}
          </button>
        ))}
      </div>
      {sent && <p className="hint" role="status" style={{ marginBottom: 16 }}>{sent}</p>}

      {shown === undefined ? (
        <Skeletons />
      ) : shown.length === 0 ? (
        <Empty icon={<Search size={22} />}>Nothing here yet.</Empty>
      ) : (
        <div className="tags">
          {shown.map((t) => (
            <article className="tag" key={t._id}>
              <div className="body">
                <div className="top">
                  <span className="cat">{CATEGORY_LABEL[t.category]} · {CONDITION_LABEL[t.condition]}</span>
                </div>
                <h3>{t.name}</h3>
                {t.description && <p className="desc">{t.description}</p>}
                <Stamp a={t.availability} />
                <div className="foot">
                  <span className="who">
                    {t.isMine ? "Yours" : t.lender.firstName}
                    {t.lender.trusted && <Trusted />}
                  </span>
                  {t.isMine ? null : t.iHaveAPendingRequest ? (
                    <span className="hint">Requested</span>
                  ) : (
                    <button className="btn sm" onClick={() => { setSent(""); setBorrowing({ id: t._id, name: t.name, booked: t.booked }); }}>
                      Borrow
                    </button>
                  )}
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      <Dialog open={!!borrowing} onClose={() => setBorrowing(null)} title={borrowing ? `Borrow the ${borrowing.name.toLowerCase()}` : ""}>
        {borrowing && (
          <BorrowForm
            toolId={borrowing.id}
            booked={borrowing.booked}
            onDone={(ok) => {
              if (ok) setSent(`Request sent for the ${borrowing.name.toLowerCase()}. You'll see the answer in My requests.`);
              setBorrowing(null);
            }}
          />
        )}
      </Dialog>
    </>
  );
}
