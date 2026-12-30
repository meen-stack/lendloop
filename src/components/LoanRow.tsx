"use client";

import { ReactNode } from "react";
import { Activity, Trusted } from "./Bits";
import { CATEGORY_LABEL, localToday, range } from "@/lib/format";

export type LoanView = {
  _id: string;
  status: "pending" | "approved" | "declined" | "cancelled" | "returned";
  startDate: string;
  endDate: string;
  tool: { name: string; category: string };
  lender: { firstName: string; trusted?: boolean };
  borrower: { firstName: string };
  activity: { kind: string; status: string; summary: string; at: number }[];
};

const WORD: Record<LoanView["status"], string> = {
  pending: "Waiting",
  approved: "On loan",
  declined: "Declined",
  cancelled: "Cancelled",
  returned: "Returned",
};

export function LoanRow({ loan, side, actions }: { loan: LoanView; side: "lender" | "borrower" | "admin"; actions?: ReactNode }) {
  const overdue = loan.status === "approved" && loan.endDate < localToday();
  return (
    <div className="row">
      <div>
        <h3>
          {loan.tool.name}
          <span className={`status ${overdue ? "overdue" : loan.status}`}>{overdue ? "Overdue" : WORD[loan.status]}</span>
        </h3>
        <div className="meta">
          <span>{range(loan.startDate, loan.endDate)}</span>
          {side === "borrower" && (
            <span style={{ display: "inline-flex", gap: 6, alignItems: "center" }}>
              from {loan.lender.firstName} {loan.lender.trusted && <Trusted />}
            </span>
          )}
          {side === "lender" && <span>for {loan.borrower.firstName}</span>}
          {side === "admin" && <span>{loan.lender.firstName} to {loan.borrower.firstName}</span>}
          <span className="cat" style={{ alignSelf: "center" }}>{CATEGORY_LABEL[loan.tool.category] ?? ""}</span>
        </div>
      </div>
      {actions && <div className="acts">{actions}</div>}
      <Activity events={loan.activity} />
    </div>
  );
}
