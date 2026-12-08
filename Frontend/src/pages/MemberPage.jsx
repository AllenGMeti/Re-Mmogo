import React, { useCallback, useEffect, useState } from "react";
import FormMessage from "../components/common/FormMessage";
import NeedsGroup from "../components/common/NeedsGroup";
import { useAuth } from "../context/AuthContext";
import { useGroup } from "../context/GroupContext";
import useForm from "../hooks/useForm";
import memberService from "../services/memberService";
import { formatDate, formatMoney, statusClass } from "../utils/format";
import { hasErrors, validateEmail, validateRequired } from "../utils/validators";

const EMPTY = { fullName: "", email: "", isSignatory: false };

function Members({ group, isSignatory, refreshGroups }) {
  const { user } = useAuth();
  const { form, handleChange, reset } = useForm(EMPTY);
  const [members, setMembers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState("");
  const [success, setSuccess] = useState("");
  const [tempPassword, setTempPassword] = useState("");

  const loadMembers = useCallback(async () => {
    try {
      setMembers((await memberService.getMembers(group.id)) || []);
    } catch (error) {
      setFormError(error.message || "Unable to load members.");
    } finally {
      setLoading(false);
    }
  }, [group.id]);

  useEffect(() => {
    setLoading(true);
    loadMembers();
  }, [loadMembers]);

  const handleSubmit = async (event) => {
    event.preventDefault();
    const found = validateRequired(["fullName", "email"], form);
    const emailError = validateEmail(form.email);
    if (emailError) found.email = emailError;

    if (hasErrors(found)) {
      setErrors(found);
      setFormError("");
      setSuccess("");
      return;
    }

    try {
      const result = await memberService.createMember(group.id, {
        full_name: form.fullName.trim(),
        email: form.email.trim(),
        is_signatory: form.isSignatory
      });
      reset(EMPTY);
      setErrors({});
      setFormError("");
      setSuccess(`${result.member.full_name} enrolled as ${result.member.member_number}.`);
      setTempPassword(result.temporary_password || "");
      loadMembers();
    } catch (error) {
      setFormError(error.message || "Unable to enroll member.");
      setSuccess("");
      setTempPassword("");
    }
  };

  const runAction = async (action, message) => {
    try {
      await action();
      setFormError("");
      setSuccess(message);
      setTempPassword("");
      await loadMembers();
      await refreshGroups();
    } catch (error) {
      setFormError(error.message || "Action failed.");
      setSuccess("");
    }
  };

  return (
    <section>
      <h2>Members</h2>
      <p>
        Members of {group.name}.
        {isSignatory ? " As a signatory you can enroll and manage members." : " Only signatories can enroll members."}
      </p>

      <div className="two-column">
        {isSignatory && (
          <div>
            <h3>Enroll Member</h3>
            <form onSubmit={handleSubmit} noValidate>
              <label htmlFor="fullName">Full Name</label>
              <input
                id="fullName"
                name="fullName"
                value={form.fullName}
                onChange={handleChange}
                aria-invalid={Boolean(errors.fullName)}
              />
              {errors.fullName && <small>{errors.fullName}</small>}

              <label htmlFor="email">Email</label>
              <input
                id="email"
                name="email"
                type="email"
                value={form.email}
                onChange={handleChange}
                aria-invalid={Boolean(errors.email)}
              />
              {errors.email && <small>{errors.email}</small>}

              <label>
                <input type="checkbox" name="isSignatory" checked={form.isSignatory} onChange={handleChange} />
                Make this member a signatory (max 2 per group)
              </label>

              <button type="submit">Add Member</button>
            </form>

            <FormMessage error={formError} success={success} />
            {tempPassword && (
              <p role="status" className="message success">
                Temporary password: <strong>{tempPassword}</strong>. Share it with the member securely; they can
                change it on their Profile page.
              </p>
            )}
          </div>
        )}

        <div>
          <h3>Member List</h3>
          {!isSignatory && <FormMessage error={formError} />}
          {loading ? (
            <p>Loading members...</p>
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th scope="col">No.</th>
                    <th scope="col">Name</th>
                    <th scope="col">Email</th>
                    <th scope="col">Joined</th>
                    <th scope="col">Contributed</th>
                    <th scope="col">Status</th>
                    {isSignatory && <th scope="col">Actions</th>}
                  </tr>
                </thead>
                <tbody>
                  {members.length === 0 ? (
                    <tr><td colSpan={isSignatory ? 7 : 6}>No members found.</td></tr>
                  ) : (
                    members.map((member) => (
                      <tr key={member.id}>
                        <td>{member.member_number}</td>
                        <td>
                          {member.full_name}{" "}
                          {Boolean(member.is_signatory) && <span className="badge badge-gold">Signatory</span>}
                        </td>
                        <td>{member.email}</td>
                        <td>{formatDate(member.join_date)}</td>
                        <td>{formatMoney(member.total_contributions)}</td>
                        <td><span className={statusClass(member.status)}>{member.status}</span></td>
                        {isSignatory && (
                          <td>
                            <div className="row-actions">
                              {member.status === "active" && (
                                <button
                                  type="button"
                                  className="secondary"
                                  onClick={() =>
                                    runAction(
                                      () => memberService.updateMember(group.id, member.id, { is_signatory: !member.is_signatory }),
                                      member.is_signatory ? "Signatory role removed." : "Signatory role granted."
                                    )
                                  }
                                >
                                  {member.is_signatory ? "Remove signatory" : "Make signatory"}
                                </button>
                              )}
                              {member.status === "active" && member.id !== user.id && (
                                <button
                                  type="button"
                                  className="danger"
                                  onClick={() => {
                                    if (window.confirm(`Remove ${member.full_name} from the group?`)) {
                                      runAction(() => memberService.removeMember(group.id, member.id), "Member removed.");
                                    }
                                  }}
                                >
                                  Remove
                                </button>
                              )}
                              {member.status !== "active" && (
                                <button
                                  type="button"
                                  className="secondary"
                                  onClick={() =>
                                    runAction(
                                      () => memberService.updateMember(group.id, member.id, { status: "active" }),
                                      "Member reactivated."
                                    )
                                  }
                                >
                                  Reactivate
                                </button>
                              )}
                            </div>
                          </td>
                        )}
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

export default function MemberPage() {
  const { isSignatory, refreshGroups } = useGroup();
  return (
    <NeedsGroup title="Members">
      {(group) => <Members group={group} isSignatory={isSignatory} refreshGroups={refreshGroups} />}
    </NeedsGroup>
  );
}
