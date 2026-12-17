/**
 * Official bilingual header of secondary-school documents (report cards and
 * transcripts), laid out like the Cameroon template schools use:
 *
 *   RÉPUBLIQUE DU CAMEROUN          [crest]        REPUBLIC OF CAMEROON
 *   Paix - Travail - Patrie                         Peace - Work - Fatherland
 *   MINISTÈRE DES ENS. SECONDAIRES                  MINISTRY OF SECONDARY EDUCATION
 *   DÉLÉGATION RÉGIONALE DU ...                     REGIONAL DELEGATION FOR THE ...
 *   DÉLÉGATION DÉPARTEMENTALE DE ...                DIVISIONAL DELEGATION OF ...
 *   LYCÉE DE ... (French name)                      G.H.S. ... (name)
 *   CREATION / OPENING / MATRICULATION No.          TEL
 *                       SCHOOL YEAR 2026/2027
 *   REF No: ____
 *
 * Every value comes from the school's own settings (Manage Settings); lines
 * the school has not filled in are left out rather than printed empty.
 */
import { findRegion } from "@/lib/cameroon-locations";

/** French article for "Délégation régionale ..." per region (stored value, lower case). */
const REGION_FR_ARTICLE: Record<string, string> = {
  adamaoua: "DE L'", centre: "DU ", est: "DE L'", "extrême-nord": "DE L'", "extreme-nord": "DE L'",
  littoral: "DU ", nord: "DU ", "nord-ouest": "DU ", ouest: "DE L'", sud: "DU ", "sud-ouest": "DU ",
};

function esc(value: unknown) {
  return `${value ?? ""}`
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function clean(value: unknown) {
  return `${value ?? ""}`.trim();
}

export interface OfficialHeaderOptions {
  /** Main colour (school name, school year). */
  color: string;
  /** Logo URL already resolved for the page. */
  logo?: string;
  /** "SCHOOL YEAR 2026/2027" line; omitted when empty. */
  academicYear?: string;
  /** Class prefix so several documents can sit on one page without clashing. */
  prefix?: string;
  /** Print the "REF No:" line (report cards). */
  showRef?: boolean;
}

export function officialRegionLines(regionValue: unknown) {
  const raw = clean(regionValue);
  if (!raw) return { en: "", fr: "" };
  const region = findRegion(raw);
  const en = (region?.en || raw).toUpperCase().replace(/-/g, " ");
  const frName = (region?.fr || raw).toUpperCase();
  const article = REGION_FR_ARTICLE[(region?.value || raw).toLowerCase()] ?? "DE ";
  return { en: `REGIONAL DELEGATION FOR THE ${en}`, fr: `DÉLÉGATION RÉGIONALE ${article}${frName}` };
}

export function buildOfficialHeader(school: Record<string, any>, options: OfficialHeaderOptions) {
  const p = options.prefix || "oh";
  const name = clean(school.name || school.school_name).toUpperCase() || "SCHOOL NAME";
  const nameFr = clean(school.name_fr || school.nameFr).toUpperCase() || name;
  const division = clean(school.division || school.department).toUpperCase();
  const region = officialRegionLines(school.region);
  const founded = clean(school.founded_year ?? school.foundedYear);
  const opening = clean(school.opening_number ?? school.openingNumber);
  const matriculation = clean(school.matriculation_number ?? school.matriculationNumber);
  const phone = clean(school.phone);
  const dash = `<span class="${p}-dash">-----------------</span>`;

  const fr = [
    `<b>RÉPUBLIQUE DU CAMEROUN</b>`, `<em>Paix - Travail - Patrie</em>`, dash,
    `<b>MINISTÈRE DES ENSEIGNEMENTS SECONDAIRES</b>`,
    ...(region.fr ? [dash, `<b>${esc(region.fr)}</b>`] : []),
    ...(division ? [dash, `<b>DÉLÉGATION DÉPARTEMENTALE DE ${esc(division)}</b>`] : []),
    dash, `<span class="${p}-name">${esc(nameFr)}</span>`,
  ];
  const en = [
    `<b>REPUBLIC OF CAMEROON</b>`, `<em>Peace - Work - Fatherland</em>`, dash,
    `<b>MINISTRY OF SECONDARY EDUCATION</b>`,
    ...(region.en ? [dash, `<b>${esc(region.en)}</b>`] : []),
    ...(division ? [dash, `<b>DIVISIONAL DELEGATION OF ${esc(division)}</b>`] : []),
    dash, `<span class="${p}-name">${esc(name)}</span>`,
  ];
  const facts = [
    founded ? `<div><b>CREATION:</b> <i>${esc(founded)}</i></div>` : "",
    opening ? `<div><b>OPENING:</b> <i>${esc(opening)}</i></div>` : "",
    matriculation ? `<div><b>MATRICULATION No.:</b> <i>${esc(matriculation)}</i></div>` : "",
  ].join("");
  const tel = phone ? `<div><b>TEL:</b> <i>${esc(phone)}</i></div>` : "";

  const css = `
    .${p}{display:grid;grid-template-columns:1fr 128px 1fr;gap:6px;align-items:start;text-transform:uppercase;color:#111827}
    .${p}-col{text-align:center;font-size:9.5px;line-height:1.3}
    .${p}-col b{font-weight:800;letter-spacing:.1px}
    .${p}-col em{display:block;font-style:normal;font-weight:700;font-size:8.5px;text-transform:none}
    .${p}-dash{display:block;color:#6b7280;font-size:8px;line-height:1.1;letter-spacing:-.5px}
    .${p}-name{display:block;font-family:Georgia,'Times New Roman',serif;font-weight:700;font-size:14.5px;color:${options.color};margin-top:1px;line-height:1.15}
    .${p}-facts{text-align:left;font-size:9px;line-height:1.45;margin-top:3px;text-transform:uppercase}
    .${p}-facts i{text-transform:none;font-weight:400}
    .${p}-crest{display:flex;align-items:center;justify-content:center;padding-top:10px}
    .${p}-crest img{width:96px;height:96px;object-fit:contain}
    .${p}-year{text-align:center;font-weight:800;font-size:15px;text-decoration:underline;text-underline-offset:3px;color:${options.color};margin:6px 0 2px;letter-spacing:.3px}
    .${p}-ref{font-size:8.5px;font-style:italic;color:#374151;margin-top:2px;text-transform:none}
    .${p}-rule{border-top:3px double #111827;margin:4px 0 10px}
  `;

  const html = `
    <header class="${p}">
      <div class="${p}-col">${fr.join("")}${facts ? `<div class="${p}-facts">${facts}</div>` : ""}</div>
      <div class="${p}-crest">${options.logo ? `<img src="${esc(options.logo)}" alt="${esc(name)}" />` : ""}</div>
      <div class="${p}-col">${en.join("")}${tel ? `<div class="${p}-facts">${tel}</div>` : ""}</div>
    </header>
    ${options.academicYear ? `<div class="${p}-year">SCHOOL YEAR ${esc(options.academicYear)}</div>` : ""}
    ${options.showRef ? `<div class="${p}-ref">REF No: ______________________________</div>` : ""}
    <div class="${p}-rule"></div>
  `;
  return { css, html };
}
