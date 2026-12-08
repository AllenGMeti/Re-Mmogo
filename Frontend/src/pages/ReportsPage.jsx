import React, { useState } from "react";
import FormMessage from "../components/common/FormMessage";
import NeedsGroup from "../components/common/NeedsGroup";
import reportService from "../services/reportService";
import { formatMoney } from "../utils/format";

function Reports({ group }) {
  const [year, setYear] = useState(String(new Date().getFullYear()));
  const [report, setReport] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (event) => {
    event.preventDefault();
    setLoading(true);
    try {
      setReport(await reportService.getYearEndReport(group.id, year));
      setError("");
    } catch (err) {
      setError(err.message || "Unable to generate the report.");
      setReport(null);
    } finally {
      setLoading(false);
    }
  };

  return (
    <section>
      <h2>Reports</h2>
      <p>Year-end view of what each member gets and who brought in the most interest.</p>

      <form onSubmit={handleSubmit} className="inline-form">
        <div>
          <label htmlFor="year">Year</label>
          <input id="year" type="number" min="2020" value={year} onChange={(event) => setYear(event.target.value)} />
        </div>
        <button type="submit" disabled={loading}>{loading ? "Generating..." : "Generate Report"}</button>
      </form>

      <FormMessage error={error} />

      {!report ? (
        <p>Choose a year and generate a report for {group.name}.</p>
      ) : (
        <div className="report-block">
          <h3>{report.group_name} - {report.year}</h3>
          <p>Total savings: {formatMoney(report.total_contributions)}</p>
          <p>Total interest earned: {formatMoney(report.total_interest_earned)}</p>
          <p>Interest share per member: {formatMoney(report.interest_share_per_member)}</p>
          <p>
            Most interest brought in:{" "}
            {report.most_interest ? `${report.most_interest.full_name} (${formatMoney(report.most_interest.interest_paid)})` : "-"}
          </p>
          <p>
            Least interest brought in:{" "}
            {report.least_interest ? `${report.least_interest.full_name} (${formatMoney(report.least_interest.interest_paid)})` : "-"}
          </p>
          <p>
            Members who reached the {formatMoney(report.target_interest)} interest target: {report.members_meeting_target} of{" "}
            {report.total_members}
          </p>

          <div className="table-wrap">
            <table>
              <caption className="visually-hidden">Year-end payout per member</caption>
              <thead>
                <tr>
                  <th scope="col">Member</th>
                  <th scope="col">Contributions</th>
                  <th scope="col">Interest Brought In</th>
                  <th scope="col">Target Met</th>
                  <th scope="col">Interest Share</th>
                  <th scope="col">Payout</th>
                  <th scope="col">Loans Owed</th>
                  <th scope="col">Net Payout</th>
                </tr>
              </thead>
              <tbody>
                {report.members.map((m) => (
                  <tr key={m.id}>
                    <td>{m.full_name}</td>
                    <td>{formatMoney(m.total_contributions)}</td>
                    <td>{formatMoney(m.interest_paid)}</td>
                    <td>
                      <span className={`badge ${m.meets_target ? "badge-green" : "badge-gold"}`}>
                        {m.meets_target ? "Yes" : "No"}
                      </span>
                    </td>
                    <td>{formatMoney(m.interest_share)}</td>
                    <td>{formatMoney(m.payout)}</td>
                    <td>{formatMoney(m.outstanding_loans)}</td>
                    <td><strong>{formatMoney(m.net_payout)}</strong></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="help-text">
            Payout = member's contributions + equal share of all interest earned. Net payout subtracts any loan
            balance the member still owes.
          </p>
        </div>
      )}
    </section>
  );
}

export default function ReportsPage() {
  return <NeedsGroup title="Reports">{(group) => <Reports group={group} />}</NeedsGroup>;
}
