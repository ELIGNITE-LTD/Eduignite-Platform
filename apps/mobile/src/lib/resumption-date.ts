/**
 * The school resumption date printed on report cards ("School resumes on ...").
 *
 * The server stores it as "YYYY-MM-DD". It is written out in full, with the day
 * of the week, so nobody misreads 06/01 as June 1st. Formatting is done by hand
 * rather than with Intl so a printed card reads the same on every device.
 */

const DAYS = {
  en: ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"],
  fr: ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"],
};
const MONTHS = {
  en: ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"],
  fr: ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"],
};

/** "2027-01-06" -> "Wednesday 6 January 2027" (en) / "mercredi 6 janvier 2027" (fr); "" when not a date. */
export function formatResumptionDate(value: unknown, lang: "en" | "fr" = "en"): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value ?? "").trim());
  if (!match) return "";
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return "";
  const weekday = DAYS[lang][date.getUTCDay()];
  const monthName = MONTHS[lang][month - 1];
  if (lang === "fr") return `${weekday} ${day === 1 ? "1er" : day} ${monthName} ${year}`;
  return `${weekday} ${day} ${monthName} ${year}`;
}
