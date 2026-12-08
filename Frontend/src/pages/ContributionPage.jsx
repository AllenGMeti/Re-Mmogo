import React, { useCallback, useEffect, useState } from "react";
import FormMessage from "../components/common/FormMessage";
import NeedsGroup from "../components/common/NeedsGroup";
import { useAuth } from "../context/AuthContext";
import { useGroup } from "../context/GroupContext";
import apiClient from "../services/ApiClient";
import useForm from "../hooks/useForm";
import contributionService from "../services/contributionService";
import { MONTHS, formatDate, formatMoney, statusClass } from "../utils/format";
import { hasErrors, validateMinNumber, validateProofFile, validateRequired } from "../utils/validators";

function Contributions({ group, isSignatory }) {
  const { user } = useAuth();
  const now = new Date();
  const initial = {
    amount: String(group.monthly_contribution || 1000),
    month: String(now.getMonth() + 1),
    year: String(now.getFullYear()),
    paymentDate: now.toISOString().split("T")[0],
    notes: ""
  };
  const { form, handleChange, reset } = useForm(initial);
  const [proof, setProof] = useState(null);
  const [fileKey, setFileKey] = useState(0);
  const [contributions, setContributions] = useState([]);
  const [balances, setBalances] = useState([]);
  const [loading, setLoading] = useState(true);
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState("");
  const [success, setSuccess] = useState("");

  const load = useCallback(async () => {
    try {
      const [list, bal] = await Promise.all([
        contributionService.getContributions(group.id),
        contributionService.getBalances(group.id, new Date().getFullYear())
      ]);
      setContributions(list || []);
      setBalances(bal || []);
    } catch (error) {
      setFormError(error.message || "Unable to load contributions.");
    } finally {
      setLoading(false);
    }
  }, [group.id]);

  useEffect(() => {
    setLoading(true);
    load();
  }, [load]);

  const handleSubmit = async (event) => {
    event.preventDefault();
    const found = validateRequired(["month", "year", "paymentDate"], form);
    const amountError = validateMinNumber(form.amount, 1);
    if (amountError || Number(form.amount) <= 0) found.amount = amountError || "Amount must be greater than 0.";
    const proofError = validateProofFile(proof);
    if (proofError) found.proof = proofError;

    if (hasErrors(found)) {
      setErrors(found);
      setFormError("");
      setSuccess("");
      return;
    }

    const body = new FormData();
    body.append("amount", form.amount);
    body.append("month", form.month);
    body.append("year", form.year);
    body.append("payment_date", form.paymentDate);
    if (form.notes) body.append("notes", form.notes);
    if (proof) body.append("proof", proof);

    try {
      await contributionService.createContribution(group.id, body);
      reset(initial);
      setProof(null);
      setFileKey((k) => k + 1);
      setErrors({});
      setFormError("");
      setSuccess("Contribution submitted. A signatory must approve it before it counts.");
      load();
    } catch (error) {
      setFormError(error.message || "Unable to record contribution.");
      setSuccess("");
    }
  };

  const viewProof = async (id) => {
    try {
      await apiClient.openFile(`/groups/${group.id}/contributions/${id}/proof`);
    } catch (error) {
      setFormError(error.message || "Unable to open the proof of payment.");
      setSuccess("");
    }
  };

  const decide = async (id, action) => {
    let reason;
    if (action === "reject") {
      reason = window.prompt("Reason for rejecting this contribution?");
      if (reason === null) return;
    }
    try {
      if (action === "approve") await contributionService.approve(group.id, id);
      else await contributionService.reject(group.id, id, reason);
      setFormError("");
      setSuccess(action === "approve" ? "Contribution approved." : "Contribution rejected.");
      load();
    } catch (error) {
      setFormError(error.message || "Action failed.");
      setSuccess("");
    }
  };

  return (
    <section>
      <h2>Contributions</h2>
      <p>
        Declare your monthly contribution of {formatMoney(group.monthly_contribution)} once you have paid. A
        signatory confirms it before it is added to your balance.
      </p>

      <div className="two-column">
        <div>
          <h3>Record My Contribution</h3>
          <form onSubmit={handleSubmit} noValidate>
            <label htmlFor="amount">Amount (P)</label>
            <input
              id="amount"
              name="amount"
              type="number"
              min="1"
              step="0.01"
              value={form.amount}
              onChange={handleChange}
              aria-invalid={Boolean(errors.amount)}
            />
            {errors.amount && <small>{errors.amount}</small>}

            <label htmlFor="month">Month</label>
            <select id="month" name="month" value={form.month} onChange={handleChange}>
              {MONTHS.map((name, index) => (
                <option key={name} value={index + 1}>{name}</option>
              ))}
            </select>

            <label htmlFor="year">Year</label>
            <input id="year" name="year" type="number" min="2020" value={form.year} onChange={handleChange} />
            {errors.year && <small>{errors.year}</small>}

            <label htmlFor="paymentDate">Payment Date</label>
            <input
              id="paymentDate"
              name="paymentDate"
              type="date"
              value={form.paymentDate}
              onChange={handleChange}
              aria-invalid={Boolean(errors.paymentDate)}
            />
            {errors.paymentDate && <small>{errors.paymentDate}</small>}

            <label htmlFor="proof">Proof of Payment (JPEG, PNG or PDF, max 5MB)</label>
            <input
              key={fileKey}
              id="proof"
              name="proof"
              type="file"
              accept="image/jpeg,image/png,application/pdf"
              onChange={(event) => setProof(event.target.files[0] || null)}
              aria-invalid={Boolean(errors.proof)}
            />
            {errors.proof && <small>{errors.proof}</small>}

            <label htmlFor="notes">Notes (optional)</label>
            <textarea id="notes" name="notes" value={form.notes} onChange={handleChange} />

            <button type="submit">Submit Contribution</button>
          </form>

          <FormMessage error={formError} success={success} />
        </div>

        <div>
          <h3>Balances for {new Date().getFullYear()}</h3>
          {loading ? (
            <p>Loading balances...</p>
          ) : (
            <div className="table-wrap">
              <table>
                <caption className="visually-hidden">Contribution balances per member</caption>
                <thead>
                  <tr>
                    <th scope="col">Member</th>
                    <th scope="col">Paid</th>
                    <th scope="col">Pending</th>
                    <th scope="col">Still Owing</th>
                    <th scope="col">Loan Balance</th>
                  </tr>
                </thead>
                <tbody>
                  {balances.length === 0 ? (
                    <tr><td colSpan="5">No balances found.</td></tr>
                  ) : (
                    balances.map((b) => (
                      <tr key={b.member_id}>
                        <td>{b.member_name}</td>
                        <td>{formatMoney(b.total_paid)}</td>
                        <td>{formatMoney(b.pending_amount)}</td>
                        <td>{formatMoney(b.balance)}</td>
                        <td>{formatMoney(b.loan_balance)}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      <h3>All Contributions</h3>
      <div className="table-wrap">
        <table>
          <caption className="visually-hidden">Contributions recorded in this group</caption>
          <thead>
            <tr>
              <th scope="col">Member</th>
              <th scope="col">Period</th>
              <th scope="col">Amount</th>
              <th scope="col">Paid On</th>
              <th scope="col">Proof</th>
              <th scope="col">Status</th>
              {isSignatory && <th scope="col">Actions</th>}
            </tr>
          </thead>
          <tbody>
            {contributions.length === 0 ? (
              <tr><td colSpan={isSignatory ? 7 : 6}>No contributions recorded.</td></tr>
            ) : (
              contributions.map((item) => (
                <tr key={item.id}>
                  <td>{item.member_name}</td>
                  <td>{MONTHS[item.month - 1]} {item.year}</td>
                  <td>{formatMoney(item.amount)}</td>
                  <td>{formatDate(item.payment_date)}</td>
                  <td>
                    {item.proof_of_payment ? (
                      <button type="button" className="secondary" onClick={() => viewProof(item.id)}>View</button>
                    ) : "-"}
                  </td>
                  <td><span className={statusClass(item.status)}>{item.status}</span></td>
                  {isSignatory && (
                    <td>
                      {item.status === "pending" && item.member_id !== user.id ? (
                        <div className="row-actions">
                          <button type="button" onClick={() => decide(item.id, "approve")}>Approve</button>
                          <button type="button" className="danger" onClick={() => decide(item.id, "reject")}>Reject</button>
                        </div>
                      ) : item.status === "pending" ? (
                        <span className="help-text">Other signatory approves</span>
                      ) : null}
                    </td>
                  )}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export default function ContributionPage() {
  const { isSignatory } = useGroup();
  return <NeedsGroup title="Contributions">{(group) => <Contributions group={group} isSignatory={isSignatory} />}</NeedsGroup>;
}
