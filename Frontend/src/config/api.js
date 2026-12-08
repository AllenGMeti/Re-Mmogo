export const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || "/api";

// Uploaded proof-of-payment files are served by the backend at /uploads/...
// (the API base URL ends in /api, the files do not).
export function fileUrl(path) {
  if (!path) return "";
  const origin = API_BASE_URL.replace(/\/api\/?$/, "");
  return `${origin}${path}`;
}
