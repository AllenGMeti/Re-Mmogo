import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import NeedsGroup from "../components/common/NeedsGroup";
import { useGroup } from "../context/GroupContext";
import groupService from "../services/groupService";
import { formatMoney } from "../utils/format";

function Overview({ group, isSignatory }) {
  const [summary, setSummary] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    setSummary(null);
    groupService
      .getSummary(group.id)
      .then((data) => !cancelled && (setSummary(data), setError("")))
      .catch((err) => !cancelled && setError(err.message || "Unable to load the summary."));
    return () => {
      cancelled = true;
    };
  }, [group.id]);

  const card = (title, value, description) => (
    <article className="card">
      <h2>{title}</h2>
      <p>{value}</p>
      <p>{description}</p>
    </article>
  );

  const pending = summary
    ? summary.pending_approvals.contributions + summary.pending_approvals.loans + summary.pending_approvals.loan_payments
    : 0;

  return (
    <section>
      <h2>Dashboard</h2>
      <p>Overview of {group.name}.</p>
      {error && <p role="alert" className="message error">{error}</p>}

      {summary && summary.signatory_count < 2 && (
        <p role="status" className="message error">
          This group has {summary.signatory_count} of 2 required signatories. Loans cannot be requested until
          a second signatory is added on the <Link to="/members">Members</Link> page.
        </p>
      )}

      {summary && isSignatory && pending > 0 && (
        <p role="status" className="message success">
          {pending} item{pending === 1 ? "" : "s"} waiting for your approval: {summary.pending_approvals.contributions}{" "}
          contribution(s), {summary.pending_approvals.loans} loan(s), {summary.pending_approvals.loan_payments}{" "}
          loan payment(s). See <Link to="/contributions">Contributions</Link> and <Link to="/loans">Loans</Link>.
        </p>
      )}

      {summary && (
        <div className="grid">
          {card("Members", summary.total_members, `${summary.signatory_count} signatories`)}
          {card("Total Savings", formatMoney(summary.total_contributions), "Approved contributions")}
          {card("Funds Available", formatMoney(summary.available_funds), "Available to lend")}
          {card("Active Loans", summary.active_loans, `${formatMoney(summary.total_loan_balance)} outstanding`)}
          {card("Interest Earned", formatMoney(summary.total_interest_earned), "From approved loan payments")}
          {card("Pending Approvals", pending, "Contributions, loans and payments")}
        </div>
      )}
      {!summary && !error && <p>Loading summary...</p>}
    </section>
  );
}

export default function DashboardPage() {
  const { isSignatory } = useGroup();
  return <NeedsGroup title="Dashboard">{(group) => <Overview group={group} isSignatory={isSignatory} />}</NeedsGroup>;
}
