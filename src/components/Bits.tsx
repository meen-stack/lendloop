"use client";

import { BadgeCheck, Bell, CircleAlert, Clock } from "lucide-react";
import { ReactNode, useEffect, useRef } from "react";
import { X } from "lucide-react";
import { ago, range, shortDate } from "@/lib/format";

export type Availability =
  | { state: "available" }
  | { state: "booked"; from: string; until: string }
  | { state: "on_loan"; until: string; overdue: boolean };

export function Stamp({ a }: { a: Availability }) {
  if (a.state === "available") return <span className="stamp available">Available</span>;
  if (a.state === "booked") return <span className="stamp booked">Booked {range(a.from, a.until)}</span>;
  return <span className="stamp on_loan">{a.overdue ? "Overdue" : `Out, back ${shortDate(a.until)}`}</span>;
}

export function Trusted() {
  return (
    <span className="trusted" title="Vouched for by a LendLoop admin">
      <BadgeCheck size={12} /> Trusted
    </span>
  );
}

type Event = { kind: string; status: string; summary: string; at: number };

const ICON: Record<string, ReactNode> = {
  request_notification: <Bell size={12} />,
  overdue_reminder: <Clock size={12} />,
  workflow_error: <CircleAlert size={12} />,
};

function label(e: Event) {
  if (e.status === "queued") return `${e.summary}, sending`;
  if (e.status === "retrying") return `${e.summary}, retrying`;
  if (e.status === "failed") return `${e.summary.replace(/^(Lender|Borrower)/, "$1 not")}, failed`;
  if (e.status === "skipped") return "Automation off on this server";
  return e.summary;
}

/** The bonus from the brief: recent automation on a loan, in plain words. */
export function Activity({ events }: { events: Event[] }) {
  if (!events.length) return null;
  return (
    <div className="activity">
      {events.map((e, i) => (
        <span key={i} className={e.status}>
          {ICON[e.kind]} {label(e)} · {ago(e.at)}
        </span>
      ))}
    </div>
  );
}

export function Dialog({
  open,
  onClose,
  title,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog ref={ref} onClose={onClose} onClick={(e) => e.target === ref.current && onClose()}>
      {open && (
        <div className="dlg">
          <header>
            <h2>{title}</h2>
            <button className="x" onClick={onClose} aria-label="Close">
              <X size={16} />
            </button>
          </header>
          {children}
        </div>
      )}
    </dialog>
  );
}

export function Empty({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <div className="empty">
      {icon}
      {children}
    </div>
  );
}

export function Skeletons({ n = 6 }: { n?: number }) {
  return (
    <div className="tags">
      {Array.from({ length: n }, (_, i) => (
        <div key={i} className="skeleton" />
      ))}
    </div>
  );
}
