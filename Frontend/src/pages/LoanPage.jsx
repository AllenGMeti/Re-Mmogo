import React, { useCallback, useEffect, useState } from "react";
import FormMessage from "../components/common/FormMessage";
import NeedsGroup from "../components/common/NeedsGroup";
import { useAuth } from "../context/AuthContext";
import { useGroup } from "../context/GroupContext";
import apiClient from "../services/ApiClient";
import useForm from "../hooks/useForm";
import loanService from "../services/loanService";
import { formatDate, formatMoney, statusClass } from "../utils/format";
import { hasErrors, validateMinNumber, validateProofFile } from "../utils/validators";

function Loans({ group, isSignatory }) {
  const { user } = useAuth();
  const { form, handleChange, reset } = useForm({ amount: "", notes: "" });
  const [loans, setLoans] = useState([]);
  const [pendingPayments, setPendingPayments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState("");
  const [success, setSuccess] = useState("");

  // Repayment form state (one loan at a time)
  const [payLoan, setPayLoan] = useState(null);
  const [payAmount, setPayAmount] = useState("");
  const [payProof, setPayProof] = useState(null);
  const [payError, setPayError] = useState("");

  // Payment history for a selected loan
  const [historyLoan, setHistoryLoan] = useState(null);
  const [history, setHistory] = useState(null);

  const load = useCallback(async () => {
    try {
      const [loanList, payments] = await Promise.all([
        loanService.getLoans(group.id),
        isSignatory ? loanService.getPendingPayments(group.id) : Promise.resolve([])
      ]);
      setLoans(loanList || []);
      setPendingPayments(payments || []);
    } catch (error) {
      setFormError(error.message || "Unable to load loans.");
    } finally {
      setLoading(false);
    }
  }, [group.id, isSignatory]);

  useEffect(() => {
    setLoading(true);
    load();
  }, [load]);

  const flash = (message, isError = false) => {
    setFormError(isError ? message : "");
    setSuccess(isError ? "" : message);
  };

  const handleApply = async (event) => {
    event.preventDefault();
    const found = {};
    const amountError = validateMinNumber(form.amount, 1);
    if (amountError) found.amount = amountError;

    if (hasErrors(found)) {
      setErrors(found);
      return;
    }

    try {
      await loanService.createLoan(group.id, { principal_amount: Number(form.amount), notes: form.notes.trim() });
      reset({ amount: "", notes: "" });
      setErrors({});
      flash("Loan request submitted. Both signatories must approve it before it is disbursed.");
      load();
    } catch (error) {
      flash(error.message || "Unable to request loan.", true);
    }
  };

  const signatoryAction = async (action, successMessage) => {
    try {
      const result = await action();
      flash(result?.message || successMessage);
      load();
      if (historyLoan) openHistory(historyLoan);
    } catch (error) {
      flash(error.message || "Action failed.", true);
    }
  };

  const reject = (call) => {
    const reason = window.prompt("Reason for rejecting?");
    if (reason === null) return;
    signatoryAction(() => call(reason), "Rejected.");
  };

  const viewProof = async (paymentId) => {
    try {
      await apiClient.openFile(`/groups/${group.id}/loans/payments/${paymentId}/proof`);
    } catch (error) {
      flash(error.message || "Unable to open the proof of payment.", true);
    }
  };

  const openHistory = async (loan) => {
    setHistoryLoan(loan);
    setHistory(null);
    try {
      setHistory(await loanService.getPayments(group.id, loan.id));
    } catch (error) {
      flash(error.message || "Unable to load payments.", true);
    }
  };

  const submitPayment = async (event) => {
    event.preventDefault();
    const amountError = validateMinNumber(payAmount, 1);
    const proofError = validateProofFile(payProof);
    if (amountError || proofError) {
      setPayError(amountError || proofError);
      return;
    }

    const body = new FormData();
    body.append("amount", payAmount);
    if (payProof) body.append("proof", payProof);

    try {
      await loanService.makePayment(group.id, payLoan.id, body);
      setPayLoan(null);
      setPayAmount("");
      setPayProof(null);
      setPayError("");
      flash("Payment submitted. It counts once a signatory approves it.");
      load();
    } catch (error) {
      setPayError(error.message || "Unable to submit payment.");
    }
  };

  const loanActions = (loan) => {
    const buttons = [];
    const alreadyApproved = loan.approved_by_signatory1 === user.id || loan.approved_by_signatory2 === user.id;

    if (isSignatory && loan.status === "pending" && !alreadyApproved) {
      buttons.push(
        <button key="a" type="button" onClick={() => signatoryAction(() => loanService.approveLoan(group.id, loan.id), "Approved.")}>
          Approve
        </button>
      );
    }
    if (isSignatory && loan.status === "approved") {
      buttons.push(
        <button key="d" type="button" onClick={() => signatoryAction(() => loanService.disburseLoan(group.id, loan.id), "Disbursed.")}>
          Disburse
        </button>
      );
    }
    if (isSignatory && ["pending", "approved"].includes(loan.status)) {
      buttons.push(
        <button key="r" type="button" className="danger" onClick={() => reject((reason) => loanService.rejectLoan(group.id, loan.id, reason))}>
          Reject
        </button>
      );
    }
    if (loan.status === "active" && loan.member_id === user.id) {
      buttons.push(
        <button key="p" type="button" onClick={() => { setPayLoan(loan); setPayAmount(""); setPayError(""); }}>
          Make payment
        </button>
      );
    }
    if (["active", "completed"].includes(loan.status)) {
      buttons.push(
        <button key="h" type="button" className="secondary" onClick={() => openHistory(loan)}>Payments</button>
      );
    }
    return <div className="row-actions">{buttons}</div>;
  };

  return (
    <section>
      <h2>Loans</h2>
      <p>
        Only members can borrow. Interest is {group.interest_rate}% of the outstanding balance each month. Loans need
        approval from both signatories; repayments need a signatory to confirm them.
      </p>

      <FormMessage error={formError} success={success} />

      <div className="two-column">
        <div>
          <h3>Request a Loan</h3>
          <form onSubmit={handleApply} noValidate>
            <label htmlFor="amount">Loan Amount (P)</label>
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

            <label htmlFor="notes">Reason</label>
            <textarea id="notes" name="notes" value={form.notes} onChange={handleChange} />

            <button type="submit">Request Loan</button>
          </form>
        </div>

        {payLoan && (
          <div>
            <h3>Pay Loan #{payLoan.id}</h3>
            <p>
              Balance {formatMoney(payLoan.balance)}. Interest due this month: {formatMoney(payLoan.interest_due)}. You
              can pay up to {formatMoney(Number(payLoan.balance) + Number(payLoan.interest_due))}.
            </p>
            <form onSubmit={submitPayment} noValidate>
              <label htmlFor="payAmount">Amount Paid (P)</label>
              <input
                id="payAmount"
                type="number"
                min="1"
                step="0.01"
                value={payAmount}
                onChange={(event) => setPayAmount(event.target.value)}
                aria-invalid={Boolean(payError)}
              />

              <label htmlFor="payProof">Proof of Payment (JPEG, PNG or PDF)</label>
              <input
                id="payProof"
                type="file"
                accept="image/jpeg,image/png,application/pdf"
                onChange={(event) => setPayProof(event.target.files[0] || null)}
              />

              <FormMessage error={payError} />
              <div className="row-actions">
                <button type="submit">Submit Payment</button>
                <button type="button" className="secondary" onClick={() => setPayLoan(null)}>Cancel</button>
              </div>
            </form>
          </div>
        )}
      </div>

      <h3>Loan List</h3>
      {loading ? (
        <p>Loading loans...</p>
      ) : (
        <div className="table-wrap">
          <table>
            <caption className="visually-hidden">Loans in this group</caption>
            <thead>
              <tr>
                <th scope="col">Member</th>
                <th scope="col">Principal</th>
                <th scope="col">Balance</th>
                <th scope="col">Applied</th>
                <th scope="col">Approvals</th>
                <th scope="col">Status</th>
                <th scope="col">Actions</th>
              </tr>
            </thead>
            <tbody>
              {loans.length === 0 ? (
                <tr><td colSpan="7">No loans found.</td></tr>
              ) : (
                loans.map((loan) => (
                  <tr key={loan.id}>
                    <td>{loan.member_name}</td>
                    <td>{formatMoney(loan.principal_amount)}</td>
                    <td>{formatMoney(loan.balance)}</td>
                    <td>{formatDate(loan.application_date)}</td>
                    <td>{loan.approvals}/2</td>
                    <td><span className={statusClass(loan.status)}>{loan.status}</span></td>
                    <td>{loanActions(loan)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {isSignatory && (
        <>
          <h3>Loan Payments Awaiting Approval</h3>
          <div className="table-wrap">
            <table>
              <caption className="visually-hidden">Repayments waiting for a signatory</caption>
              <thead>
                <tr>
                  <th scope="col">Member</th>
                  <th scope="col">Loan</th>
                  <th scope="col">Amount</th>
                  <th scope="col">Date</th>
                  <th scope="col">Proof</th>
                  <th scope="col">Actions</th>
                </tr>
              </thead>
              <tbody>
                {pendingPayments.length === 0 ? (
                  <tr><td colSpan="6">Nothing waiting.</td></tr>
                ) : (
                  pendingPayments.map((p) => (
                    <tr key={p.id}>
                      <td>{p.member_name}</td>
                      <td>#{p.loan_id}</td>
                      <td>{formatMoney(p.amount)}</td>
                      <td>{formatDate(p.payment_date)}</td>
                      <td>
                        {p.proof_of_payment ? (
                          <button type="button" className="secondary" onClick={() => viewProof(p.id)}>View</button>
                        ) : "-"}
                      </td>
                      <td>
                        {p.member_id === user.id ? (
                          <span className="help-text">Other signatory approves</span>
                        ) : (
                          <div className="row-actions">
                            <button type="button" onClick={() => signatoryAction(() => loanService.approvePayment(group.id, p.id), "Payment approved.")}>
                              Approve
                            </button>
                            <button type="button" className="danger" onClick={() => reject((reason) => loanService.rejectPayment(group.id, p.id, reason))}>
                              Reject
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </>
      )}

      {historyLoan && (
        <div className="report-block">
          <h3>Payments for loan #{historyLoan.id} ({historyLoan.member_name})</h3>
          {!history ? (
            <p>Loading payments...</p>
          ) : (
            <>
              <p>
                Paid so far {formatMoney(history.summary.total_paid)} (interest{" "}
                {formatMoney(history.summary.total_interest_paid)}, principal{" "}
                {formatMoney(history.summary.total_principal_paid)}).
              </p>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th scope="col">Date</th>
                      <th scope="col">Amount</th>
                      <th scope="col">Interest</th>
                      <th scope="col">Principal</th>
                      <th scope="col">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {history.payments.length === 0 ? (
                      <tr><td colSpan="5">No payments yet.</td></tr>
                    ) : (
                      history.payments.map((p) => (
                        <tr key={p.id}>
                          <td>{formatDate(p.payment_date)}</td>
                          <td>{formatMoney(p.amount)}</td>
                          <td>{p.status === "approved" ? formatMoney(p.interest_paid) : "-"}</td>
                          <td>{p.status === "approved" ? formatMoney(p.principal_paid) : "-"}</td>
                          <td><span className={statusClass(p.status)}>{p.status}</span></td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </>
          )}
          <button type="button" className="secondary" onClick={() => setHistoryLoan(null)}>Close</button>
        </div>
      )}
    </section>
  );
}

export default function LoanPage() {
  const { isSignatory } = useGroup();
  return <NeedsGroup title="Loans">{(group) => <Loans group={group} isSignatory={isSignatory} />}</NeedsGroup>;
}
