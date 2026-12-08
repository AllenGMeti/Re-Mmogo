import { useCallback, useState } from "react";

// Minimal controlled-form helper: values, change handler, reset.
export default function useForm(initialValues) {
  const [form, setForm] = useState(initialValues);

  const handleChange = useCallback((event) => {
    const { name, value, type, checked } = event.target;
    setForm((current) => ({ ...current, [name]: type === "checkbox" ? checked : value }));
  }, []);

  const reset = useCallback((values = initialValues) => setForm(values), [initialValues]);

  return { form, setForm, handleChange, reset };
}
