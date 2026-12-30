"use client";

import { FormEvent, useState } from "react";
import { useMutation } from "convex/react";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { CATEGORIES, CATEGORY_LABEL, CONDITIONS, CONDITION_LABEL, errorText } from "@/lib/format";
import type { Category, Condition } from "../../convex/lib/validators";

export type ToolDraft = { _id?: Id<"tools">; name: string; category: string; condition: string; description: string };

export function ToolForm({ initial, onDone }: { initial?: ToolDraft; onDone: () => void }) {
  const create = useMutation(api.tools.create);
  const update = useMutation(api.tools.update);
  const [draft, setDraft] = useState<ToolDraft>(
    initial ?? { name: "", category: "power_tools", condition: "good", description: "" },
  );
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const fields = {
      name: draft.name,
      category: draft.category as Category,
      condition: draft.condition as Condition,
      description: draft.description,
    };
    try {
      if (draft._id) await update({ toolId: draft._id, ...fields });
      else await create(fields);
      onDone();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="dlg" style={{ padding: 0 }}>
      <div className="field">
        <label htmlFor="name">Name</label>
        <input id="name" required minLength={2} maxLength={60} autoFocus value={draft.name}
          placeholder="Cordless drill" onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
      </div>
      <div className="split">
        <div className="field">
          <label htmlFor="category">Category</label>
          <select id="category" value={draft.category} onChange={(e) => setDraft({ ...draft, category: e.target.value })}>
            {CATEGORIES.map((c) => <option key={c} value={c}>{CATEGORY_LABEL[c]}</option>)}
          </select>
        </div>
        <div className="field">
          <label htmlFor="condition">Condition</label>
          <select id="condition" value={draft.condition} onChange={(e) => setDraft({ ...draft, condition: e.target.value })}>
            {CONDITIONS.map((c) => <option key={c} value={c}>{CONDITION_LABEL[c]}</option>)}
          </select>
        </div>
      </div>
      <div className="field">
        <label htmlFor="description">Short description</label>
        <textarea id="description" maxLength={280} value={draft.description}
          placeholder="What it comes with, anything to know." onChange={(e) => setDraft({ ...draft, description: e.target.value })} />
        <span className="hint">{280 - draft.description.length} characters left</span>
      </div>
      {error && <p className="err" role="alert">{error}</p>}
      <footer>
        <button type="button" className="btn ghost" onClick={onDone}>Cancel</button>
        <button className="btn" disabled={busy}>{draft._id ? "Save" : "List it"}</button>
      </footer>
    </form>
  );
}
