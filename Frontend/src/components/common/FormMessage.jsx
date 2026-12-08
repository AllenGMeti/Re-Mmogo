import React from "react";

export default function FormMessage({ error, success }) {
  if (!error && !success) {
    return null;
  }

  return (
    <p role={error ? "alert" : "status"} className={error ? "message error" : "message success"}>
      {error || success}
    </p>
  );
}
