import React, { useState } from "react";
import { Link, Navigate } from "react-router-dom";
import FormMessage from "../components/common/FormMessage";
import { useAuth } from "../context/AuthContext";
import useForm from "../hooks/useForm";
import { hasErrors, validateEmail, validateRequired } from "../utils/validators";

export default function RegisterPage() {
  const { isAuthenticated, register } = useAuth();
  const { form, handleChange } = useForm({ fullName: "", email: "", password: "" });
  const [errors, setErrors] = useState({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState("");

  if (isAuthenticated) {
    return <Navigate to="/dashboard" replace />;
  }

  const handleSubmit = async (event) => {
    event.preventDefault();
    const found = validateRequired(["fullName", "email", "password"], form);
    const emailError = validateEmail(form.email);
    if (emailError) found.email = emailError;
    if (form.password && form.password.length < 6) {
      found.password = "Password must be at least 6 characters.";
    }

    if (hasErrors(found)) {
      setErrors(found);
      setFormError("");
      return;
    }

    setIsSubmitting(true);
    setErrors({});
    setFormError("");
    try {
      await register({ ...form, email: form.email.trim(), fullName: form.fullName.trim() });
    } catch (error) {
      setFormError(error.message || "Unable to register.");
      setIsSubmitting(false);
    }
  };

  const field = (name, label, type = "text", autoComplete) => (
    <>
      <label htmlFor={name}>{label}</label>
      <input
        id={name}
        name={name}
        type={type}
        autoComplete={autoComplete}
        value={form[name]}
        onChange={handleChange}
        aria-invalid={Boolean(errors[name])}
        aria-describedby={errors[name] ? `${name}-error` : undefined}
      />
      {errors[name] && <small id={`${name}-error`}>{errors[name]}</small>}
    </>
  );

  return (
    <main className="public-page">
      <h1>Create Account</h1>
      <form onSubmit={handleSubmit} noValidate>
        {field("fullName", "Full Name", "text", "name")}
        {field("email", "Email", "email", "email")}
        {field("password", "Password", "password", "new-password")}

        <button type="submit" disabled={isSubmitting}>
          {isSubmitting ? "Creating account..." : "Register"}
        </button>
      </form>

      <FormMessage error={formError} />
      <p>
        Already registered? <Link to="/login">Login here</Link>
      </p>
    </main>
  );
}
