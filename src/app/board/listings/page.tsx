"use client";

import { useToday } from "@/lib/useToday";
import { useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { Plus, Wrench } from "lucide-react";
import { api } from "../../../../convex/_generated/api";
import { Dialog, Empty, Skeletons, Stamp } from "@/components/Bits";
import { ToolForm, type ToolDraft } from "@/components/ToolForm";
import { CATEGORY_LABEL, CONDITION_LABEL, errorText } from "@/lib/format";

export default function Listings() {
  const today = useToday();
  const tools = useQuery(api.tools.mine, today ? { today } : "skip");
  const remove = useMutation(api.tools.remove);
  const [editing, setEditing] = useState<ToolDraft | null>(null);
  const [error, setError] = useState("");

  async function del(id: ToolDraft["_id"], name: string) {
    if (!id || !confirm(`Delete ${name}? Waiting requests will be declined.`)) return;
    setError("");
    try {
      await remove({ toolId: id });
    } catch (e) {
      setError(errorText(e));
    }
  }

  const blank = { name: "", category: "power_tools", condition: "good", description: "" };
  return (
    <>
      <div className="page-head">
        <h1>My listings</h1>
        <button className="btn" onClick={() => setEditing(blank)}><Plus size={16} /> List a tool</button>
      </div>
      {error && <p className="err" role="alert" style={{ marginBottom: 16 }}>{error}</p>}
      {tools === undefined ? (
        <Skeletons n={3} />
      ) : tools.length === 0 ? (
        <Empty icon={<Wrench size={22} />}>
          <span>Nothing listed yet.</span>
          <button className="btn hi" onClick={() => setEditing(blank)}>List your first tool</button>
        </Empty>
      ) : (
        <div className="tags">
          {tools.map((t) => (
            <article className="tag" key={t._id}>
              <div className="body">
                <span className="cat">{CATEGORY_LABEL[t.category]} · {CONDITION_LABEL[t.condition]}</span>
                <h3>{t.name}</h3>
                {t.description && <p className="desc">{t.description}</p>}
                <Stamp a={t.availability} />
                <div className="foot">
                  <span className="who">{t.pendingRequests ? `${t.pendingRequests} waiting` : "No requests"}</span>
                  <span style={{ display: "flex", gap: 14 }}>
                    <button className="link" onClick={() => setEditing(t)}>Edit</button>
                    <button className="link" onClick={() => del(t._id, t.name)}>Delete</button>
                  </span>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
      <Dialog open={!!editing} onClose={() => setEditing(null)} title={editing?._id ? "Edit listing" : "List a tool"}>
        {editing && <ToolForm initial={editing} onDone={() => setEditing(null)} />}
      </Dialog>
    </>
  );
}
