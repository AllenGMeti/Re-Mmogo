export function validateRequired(fields, values) {
  const errors = {};

  fields.forEach((field) => {
    if (!String(values[field] ?? "").trim()) {
      errors[field] = "This field is required.";
    }
  });

  return errors;
}

export function validateEmail(email) {
  if (!email) {
    return "Email is required.";
  }

  return /^\S+@\S+\.\S+$/.test(email) ? "" : "Enter a valid email address.";
}

export function validateMinNumber(value, minimum) {
  if (value === "" || value === null || value === undefined) {
    return "This field is required.";
  }

  return Number(value) >= minimum ? "" : `Value must be at least ${minimum}.`;
}

export function validateProofFile(file) {
  if (!file) return "";
  if (!["image/jpeg", "image/png", "application/pdf"].includes(file.type)) {
    return "Proof must be a JPEG, PNG or PDF file.";
  }
  return file.size <= 5 * 1024 * 1024 ? "" : "Proof must be smaller than 5MB.";
}

export function hasErrors(errors) {
  return Object.values(errors).some(Boolean);
}
