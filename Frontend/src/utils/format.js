export function formatMoney(value) {
  const amount = Number(value || 0);
  return `P${amount.toLocaleString("en-BW", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function formatDate(value) {
  if (!value) return "-";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString("en-GB");
}

export const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December"
];

const STATUS_CLASS = {
  approved: "badge-green",
  active: "badge-green",
  completed: "badge-gray",
  pending: "badge-gold",
  suspended: "badge-gold",
  rejected: "badge-red",
  inactive: "badge-red"
};

export function statusClass(status) {
  return `badge ${STATUS_CLASS[status] || "badge-gray"}`;
}
