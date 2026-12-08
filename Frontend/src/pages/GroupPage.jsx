import React, { useState } from "react";
import FormMessage from "../components/common/FormMessage";
import { useGroup } from "../context/GroupContext";
import useForm from "../hooks/useForm";
import groupService from "../services/groupService";
import { formatMoney } from "../utils/format";
import { hasErrors, validateEmail, validateMinNumber, validateRequired } from "../utils/validators";

const EMPTY = {
  name: "",
  registrationNumber: "",
  description: "",
  monthlyContribution: "1000",
  yearlyInterestTarget: "5000",
  secondSignatoryName: "",
  secondSignatoryEmail: ""
};

export default function GroupPage() {
  const { groups, currentGroup, loading, selectGroup, refreshGroups } = useGroup();
  const { form, handleChange, reset } = useForm(EMPTY);
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState("");
  const [success, setSuccess] = useState("");
  const [tempPassword, setTempPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (event) => {
    event.preventDefault();
    const found = validateRequired(["name"], form);
    const contribError = validateMinNumber(form.monthlyContribution, 1);
    const targetError = validateMinNumber(form.yearlyInterestTarget, 0);
    if (contribError) found.monthlyContribution = contribError;
    if (targetError) found.yearlyInterestTarget = targetError;
    if (form.secondSignatoryEmail) {
      const emailError = validateEmail(form.secondSignatoryEmail);
      if (emailError) found.secondSignatoryEmail = emailError;
    }

    if (hasErrors(found)) {
      setErrors(found);
      setFormError("");
      setSuccess("");
      return;
    }

    setSubmitting(true);
    setErrors({});
    try {
      const result = await groupService.createGroup({
        name: form.name.trim(),
        registration_number: form.registrationNumber.trim() || undefined,
        description: form.description.trim() || undefined,
        monthly_contribution: Number(form.monthlyContribution),
        target_interest: Number(form.yearlyInterestTarget),
        second_signatory_email: form.secondSignatoryEmail.trim() || undefined,
        second_signatory_name: form.secondSignatoryName.trim() || undefined
      });
      reset(EMPTY);
      setFormError("");
      setSuccess("Group registered. You are its first signatory.");
      setTempPassword(result.second_signatory_temporary_password || "");
      await refreshGroups();
      selectGroup(result.group.id);
    } catch (error) {
      setFormError(error.message || "Unable to create group.");
      setSuccess("");
    } finally {
      setSubmitting(false);
    }
  };

  const textField = (name, label, props = {}) => (
    <>
      <label htmlFor={name}>{label}</label>
      <input
        id={name}
        name={name}
        value={form[name]}
        onChange={handleChange}
        aria-invalid={Boolean(errors[name])}
        aria-describedby={errors[name] ? `${name}-error` : undefined}
        {...props}
      />
      {errors[name] && <small id={`${name}-error`}>{errors[name]}</small>}
    </>
  );

  return (
    <section>
      <h2>Groups</h2>
      <p>Register motshelo groups. Every group needs two signatories to approve loans and payments.</p>

      <div className="two-column">
        <div>
          <h3>Register Group</h3>
          <form onSubmit={handleSubmit} noValidate>
            {textField("name", "Group Name")}
            {textField("registrationNumber", "Registration Number (optional)")}

            <label htmlFor="description">Description</label>
            <textarea id="description" name="description" value={form.description} onChange={handleChange} />

            {textField("monthlyContribution", "Monthly Contribution (P)", { type: "number", min: "1" })}
            {textField("yearlyInterestTarget", "Yearly Interest Target per Member (P)", { type: "number", min: "0" })}

            <fieldset>
              <legend>Second signatory (you are the first)</legend>
              {textField("secondSignatoryName", "Name")}
              {textField("secondSignatoryEmail", "Email", { type: "email" })}
              <p className="help-text">Optional now - you can also add them later on the Members page.</p>
            </fieldset>

            <button type="submit" disabled={submitting}>{submitting ? "Saving..." : "Save Group"}</button>
          </form>

          <FormMessage error={formError} success={success} />
          {tempPassword && (
            <p role="status" className="message success">
              Temporary password for the second signatory: <strong>{tempPassword}</strong>. Share it with them
              securely; they can change it on their Profile page.
            </p>
          )}
        </div>

        <div>
          <h3>My Groups</h3>
          {loading && groups.length === 0 ? (
            <p>Loading groups...</p>
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th scope="col">Name</th>
                    <th scope="col">Contribution</th>
                    <th scope="col">Interest Target</th>
                    <th scope="col">Role</th>
                    <th scope="col"><span className="visually-hidden">Actions</span></th>
                  </tr>
                </thead>
                <tbody>
                  {groups.length === 0 ? (
                    <tr><td colSpan="5">No groups yet.</td></tr>
                  ) : (
                    groups.map((group) => (
                      <tr key={group.id}>
                        <td>{group.name}</td>
                        <td>{formatMoney(group.monthly_contribution)}</td>
                        <td>{formatMoney(group.target_interest)}</td>
                        <td>
                          <span className={`badge ${group.is_signatory ? "badge-gold" : "badge-gray"}`}>
                            {group.is_signatory ? "Signatory" : "Member"}
                          </span>
                        </td>
                        <td>
                          {currentGroup?.id === group.id ? (
                            <span className="badge badge-green">Current</span>
                          ) : (
                            <button type="button" className="secondary" onClick={() => selectGroup(group.id)}>
                              Switch
                            </button>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
