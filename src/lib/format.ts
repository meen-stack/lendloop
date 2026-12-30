export const CATEGORY_LABEL: Record<string, string> = {
  power_tools: "Power tools",
  hand_tools: "Hand tools",
  garden: "Garden",
  kitchen: "Kitchen",
  camping: "Camping",
  cleaning: "Cleaning",
  ladders: "Ladders",
  other: "Other",
};
export const CATEGORIES = Object.keys(CATEGORY_LABEL);

export const CONDITION_LABEL: Record<string, string> = {
  like_new: "Like new",
  good: "Good",
  fair: "Fair",
  well_loved: "Well loved",
};
export const CONDITIONS = Object.keys(CONDITION_LABEL);

/** The visitor's own calendar day, used to label availability. */
export function localToday(offsetDays = 0) {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${m}-${day}`;
}

export function shortDate(iso: string) {
  const d = new Date(`${iso}T12:00:00`);
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

export function range(start: string, end: string) {
  return start === end ? shortDate(start) : `${shortDate(start)} to ${shortDate(end)}`;
}

export function ago(ms: number) {
  const s = Math.max(1, Math.round((Date.now() - ms) / 1000));
  if (s < 60) return "just now";
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.round(h / 24);
  return d === 1 ? "yesterday" : `${d} days ago`;
}

export function errorText(e: unknown) {
  const data = (e as { data?: { message?: string } })?.data;
  if (data?.message) return data.message;
  return "Something went wrong. Try again.";
}
