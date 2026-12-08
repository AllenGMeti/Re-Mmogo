import React, { useState } from "react";
import { Link, Navigate } from "react-router-dom";
import FormMessage from "../components/common/FormMessage";
import { useAuth } from "../context/AuthContext";
import useForm from "../hooks/useForm";
import { hasErrors, validateEmail, validateRequired } from "../utils/validators";

export default function LoginPage() {
  const { isAuthenticated, login } = useAuth();
  const { form, handleChange } = useForm({ email: "", password: "" });
  const [errors, setErrors] = useState({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState("");

  if (isAuthenticated) {
    return <Navigate to="/dashboard" replace />;
  }

  const handleSubmit = async (event) => {
    event.preventDefault();
    const found = validateRequired(["email", "password"], form);
    const emailError = validateEmail(form.email);
    if (emailError) found.email = emailError;

    if (hasErrors(found)) {
      setErrors(found);
      setFormError("");
      return;
    }

    setIsSubmitting(true);
    setErrors({});
    setFormError("");
    try {
      await login({ email: form.email.trim(), password: form.password });
    } catch (error) {
      setFormError(error.message || "Unable to login.");
      setIsSubmitting(false);
    }
  };

  return (
    <main className="public-page">
      <h1>Login</h1>
      <form onSubmit={handleSubmit} noValidate>
        <label htmlFor="email">Email</label>
        <input
          id="email"
          name="email"
          type="email"
          autoComplete="email"
          value={form.email}
          onChange={handleChange}
          aria-invalid={Boolean(errors.email)}
          aria-describedby={errors.email ? "email-error" : undefined}
        />
        {errors.email && <small id="email-error">{errors.email}</small>}

        <label htmlFor="password">Password</label>
        <input
          id="password"
          name="password"
          type="password"
          autoComplete="current-password"
          value={form.password}
          onChange={handleChange}
          aria-invalid={Boolean(errors.password)}
          aria-describedby={errors.password ? "password-error" : undefined}
        />
        {errors.password && <small id="password-error">{errors.password}</small>}

        <button type="submit" disabled={isSubmitting}>
          {isSubmitting ? "Signing in..." : "Sign In"}
        </button>
      </form>

      <FormMessage error={formError} />
      <p>
        Need an account? <Link to="/register">Register here</Link>
      </p>
    </main>
  );
}
