import React, { useState } from "react";
import FormMessage from "../components/common/FormMessage";
import { useAuth } from "../context/AuthContext";
import useForm from "../hooks/useForm";
import authService from "../services/authService";
import { hasErrors, validateRequired } from "../utils/validators";

export default function ProfilePage() {
  const { user } = useAuth();
  const { form, handleChange, reset } = useForm({ currentPassword: "", newPassword: "" });
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState("");
  const [success, setSuccess] = useState("");

  const handleSubmit = async (event) => {
    event.preventDefault();
    const found = validateRequired(["currentPassword", "newPassword"], form);
    if (form.newPassword && form.newPassword.length < 6) {
      found.newPassword = "New password must be at least 6 characters.";
    }
    if (hasErrors(found)) {
      setErrors(found);
      return;
    }

    try {
      await authService.changePassword({ current_password: form.currentPassword, new_password: form.newPassword });
      reset({ currentPassword: "", newPassword: "" });
      setErrors({});
      setFormError("");
      setSuccess("Password updated.");
    } catch (error) {
      setFormError(error.message || "Unable to update password.");
      setSuccess("");
    }
  };

  return (
    <section>
      <h2>Profile</h2>
      <p>{user?.full_name} ({user?.email})</p>

      <div className="two-column">
        <div>
          <h3>Change Password</h3>
          <form onSubmit={handleSubmit} noValidate>
            <label htmlFor="currentPassword">Current Password</label>
            <input
              id="currentPassword"
              name="currentPassword"
              type="password"
              autoComplete="current-password"
              value={form.currentPassword}
              onChange={handleChange}
              aria-invalid={Boolean(errors.currentPassword)}
            />
            {errors.currentPassword && <small>{errors.currentPassword}</small>}

            <label htmlFor="newPassword">New Password</label>
            <input
              id="newPassword"
              name="newPassword"
              type="password"
              autoComplete="new-password"
              value={form.newPassword}
              onChange={handleChange}
              aria-invalid={Boolean(errors.newPassword)}
            />
            {errors.newPassword && <small>{errors.newPassword}</small>}

            <button type="submit">Update Password</button>
          </form>
          <FormMessage error={formError} success={success} />
        </div>
      </div>
    </section>
  );
}
