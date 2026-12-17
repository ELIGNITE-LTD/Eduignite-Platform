import { resolveMediaUrl } from "@/lib/media";
import { FAIL_BG, FAIL_RED, getDocumentStyle, readableText, tint } from "@/lib/document-styles";
import { buildOfficialHeader } from "@/lib/official-header";

/**
 * Official multi-year transcript.
 *
 * Renders the exact official-transcript design used across web, desktop and
 * mobile: bilingual Cameroon header with region/division/P.O. box, school
 * crest, OFFICIAL TRANSCRIPT title, student identity box, the First Cycle
 * table (each class level with T1/T2/T3/Ann per subject and a coefficient-
 * weighted annual average row), the Second Cycle table, and the Date /
 * Registrar-Principal signature lines. The same HTML is shown on screen and
 * rendered into the downloaded PDF so the document is identical everywhere.
 */


function escapeHtml(value: unknown) {
  return `${value ?? ""}`
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function clean(value: unknown, fallback = "") {
  const text = `${value ?? ""}`.trim();
  return text || fallback;
}

/** Below 10/20 (the Cameroon pass mark): printed in red. Blank is never failing. */
function failing(value: unknown) {
  if (value === null || value === undefined || value === "") return false;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed < 10;
}

function cell(value: unknown, cls = "") {
  const classes = [cls, failing(value) ? "fail" : ""].filter(Boolean).join(" ");
  return `<td${classes ? ` class="${classes}"` : ""}>${fmt(value)}</td>`;
}

function fmt(value: unknown) {
  if (value === null || value === undefined || value === "") return "";
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed.toFixed(2) : "";
}

function formatDate(value: unknown) {
  const text = `${value ?? ""}`.trim();
  if (!text) return "";
  const d = new Date(text);
  if (Number.isNaN(d.getTime())) return text;
  const dd = String(d.getDate()).padStart(2, "0");
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  return `${dd}/${mm}/${d.getFullYear()}`;
}

function sexLabel(value: unknown) {
  const text = `${value ?? ""}`.trim().toLowerCase();
  if (["male", "m", "masculin"].includes(text)) return "Male";
  if (["female", "f", "feminin", "féminin"].includes(text)) return "Female";
  return clean(value);
}

type CycleData = {
  levels: string[];
  rows: { subject: string; coefficient?: number; cells: Record<string, { t1: number | null; t2: number | null; t3: number | null; ann: number | null } | null> }[];
  annual: Record<string, number | null>;
};

function cycleTable(title: string, cycle: CycleData | undefined | null) {
  const levels = cycle?.levels || [];
  const rows = cycle?.rows || [];
  if (!levels.length || !rows.length) return "";

  const levelHeads = levels
    .map((level) => `<th colspan="4" class="lvl">${escapeHtml(level.toUpperCase())}</th>`)
    .join("");
  const termHeads = levels
    .map(() => `<th>T1</th><th>T2</th><th>T3</th><th class="ann">Ann</th>`)
    .join("");

  const bodyRows = rows
    .map((row) => {
      const cells = levels
        .map((level) => {
          const c = row.cells?.[level];
          if (!c) return `<td></td><td></td><td></td><td class="ann"></td>`;
          return `${cell(c.t1)}${cell(c.t2)}${cell(c.t3)}${cell(c.ann, "ann")}`;
        })
        .join("");
      return `<tr><td class="subj">${escapeHtml(row.subject)}</td>${cells}</tr>`;
    })
    .join("");

  const annualCells = levels
    .map((level) => {
      const avg = cycle?.annual?.[level];
      const label = avg === null || avg === undefined ? "" : `${fmt(avg)}/20`;
      return `<td colspan="3"></td><td class="ann avg${failing(avg) ? " fail" : ""}">${label}</td>`;
    })
    .join("");

  return `
    <div class="cycle-bar">${escapeHtml(title)}</div>
    <table class="tr-tbl">
      <thead>
        <tr><th rowspan="2" class="subj-h">SUBJECTS</th>${levelHeads}</tr>
        <tr>${termHeads}</tr>
      </thead>
      <tbody>
        ${bodyRows}
        <tr class="annual"><td class="subj">ANNUAL AVERAGE</td>${annualCells}</tr>
      </tbody>
    </table>
  `;
}

export function buildOfficialTranscriptHtml(data: any, options: { style?: Record<string, any> | null } = {}) {
  const student = data?.student || {};
  const school = data?.school || {};
  const style = getDocumentStyle("transcript", options.style, data?.document_style);
  const c = style.colors;
  const NAVY = c.primary;
  const TH = c.table_header;
  const template = style.template;
  const logo = resolveMediaUrl(clean(school.logo || school.logo_url));
  const photo = resolveMediaUrl(clean(student.photo || student.avatar));
  const header = buildOfficialHeader(school, { color: NAVY, logo, prefix: "tr-oh" });
  const templateCss =
    template === "modern"
      ? `.transcript.t-modern .tr-top{background:${c.header_bg};margin:-26px -34px 0;padding:18px 34px 2px}
         .transcript.t-modern .tr-title{background:${NAVY};color:${readableText(NAVY)};padding:7px 0;border-radius:999px;margin:8px auto 12px;width:420px;-webkit-print-color-adjust:exact;print-color-adjust:exact}
         .transcript.t-modern .tr-rule{display:none}
         .transcript.t-modern .tr-photo,.transcript.t-modern .tr-info{border-radius:16px;border-color:${tint(NAVY, 0.6)}}
         .transcript.t-modern table.tr-tbl th.lvl{background:${c.secondary};color:${NAVY}}
         .transcript.t-modern table.tr-tbl tr:nth-child(even) td{background:${tint(NAVY, 0.96)}}
         .transcript.t-modern .cycle-bar{border-radius:999px 999px 0 0;background:linear-gradient(90deg,${TH},${c.accent})}`
      : template === "minimal"
        ? `.transcript.t-minimal .cycle-bar{background:#fff;color:${NAVY};border-bottom:2px solid ${NAVY};border-radius:0;padding-left:0}
           .transcript.t-minimal table.tr-tbl th,.transcript.t-minimal table.tr-tbl th.lvl,.transcript.t-minimal table.tr-tbl th.ann{background:#fff;border-color:#9ca3af}
           .transcript.t-minimal table.tr-tbl td{border-color:#e5e7eb}
           .transcript.t-minimal table.tr-tbl td.ann,.transcript.t-minimal table.tr-tbl tr.annual td{background:#fff}
           .transcript.t-minimal .tr-photo,.transcript.t-minimal .tr-info{border-radius:0;border-color:#9ca3af;border-width:1px}`
        : "";

  return `
    <style>
      .transcript-wrap{width:100%;overflow-x:auto;background:#eef1f4;padding:8px}
      .transcript{box-sizing:border-box;width:1123px;margin:0 auto;background:#fff;color:#111827;
        padding:26px 34px 30px;font-family:Arial,Helvetica,sans-serif;font-size:12px;text-transform:uppercase}
      .transcript *{box-sizing:border-box}
      ${header.css}
      .tr-school{text-align:center;font-weight:700;font-size:17px;color:${NAVY};margin-top:10px;letter-spacing:.5px;text-transform:uppercase;font-family:Georgia,serif}
      .tr-title{text-align:center;font-weight:700;font-size:19px;color:#111827;letter-spacing:5px;margin:8px 0 10px}
      .tr-rule{height:3px;background:${NAVY};margin-bottom:16px}
      .tr-id{display:grid;grid-template-columns:120px 1fr;gap:16px;margin-bottom:18px}
      .tr-photo{border:1.5px solid ${NAVY};border-radius:10px;background:#f5f8fb;height:110px;display:flex;align-items:center;justify-content:center;color:#94a3b8;font-size:11px;overflow:hidden}
      .tr-photo img{width:100%;height:100%;object-fit:cover}
      .tr-info{border:1.5px solid ${NAVY};border-radius:10px;padding:14px 18px;display:grid;grid-template-columns:150px 1fr 150px 1fr;gap:10px 8px;align-content:center;font-size:12.5px}
      .tr-info .k{font-weight:700;color:#111827}
      .cycle-bar{background:${TH};color:${readableText(TH)};-webkit-print-color-adjust:exact;print-color-adjust:exact;font-weight:700;letter-spacing:.6px;padding:8px 14px;border-radius:4px 4px 0 0;font-size:12.5px;margin-top:14px}
      table.tr-tbl{width:100%;border-collapse:collapse;font-size:11px;text-align:center}
      table.tr-tbl th{border:1px solid ${NAVY};padding:5px 3px;font-weight:700;color:#111827;background:#f1f5f9}
      table.tr-tbl th.lvl{background:${c.secondary};color:${NAVY}}
      table.tr-tbl th.subj-h{text-align:left;padding-left:8px;background:#fff;color:#6b7280;font-size:10px}
      table.tr-tbl th.ann{background:#dbe4ee}
      table.tr-tbl td{border:1px solid #b6c2d1;padding:5px 3px;color:#1f2937}
      table.tr-tbl td.subj{text-align:left;padding-left:8px;font-weight:700;color:#111827}
      table.tr-tbl td.ann{font-weight:700;color:${NAVY};background:#f4f7fa}
      table.tr-tbl tr.annual td{background:#eef3f8;font-weight:700;color:${NAVY};border-color:${NAVY}}
      table.tr-tbl tr.annual td.avg{font-size:11.5px}
      /* Below 10/20: red, whatever the school's colours. */
      .transcript table.tr-tbl td.fail,.transcript table.tr-tbl tr.annual td.fail{color:${FAIL_RED};background:${FAIL_BG};font-weight:800;-webkit-print-color-adjust:exact;print-color-adjust:exact}
      ${templateCss}
      .tr-foot{display:flex;justify-content:space-between;margin-top:34px;padding:0 24px}
      .tr-foot .sig{text-align:center;font-size:12px;font-weight:700;color:#111827}
      .tr-foot .sig .line{border-top:1.5px solid #111827;width:230px;margin-bottom:6px}
      @media print{html,body{background:#fff!important}.transcript-wrap{padding:0;background:#fff;overflow:visible}}
    </style>
    <div class="transcript-wrap">
      <section class="transcript t-${template}" data-template="${template}">
        <div class="tr-top">${header.html}</div>
        <div class="tr-title">OFFICIAL TRANSCRIPT</div>
        <div class="tr-rule"></div>

        <div class="tr-id">
          <div class="tr-photo">${photo ? `<img src="${escapeHtml(photo)}" alt="photo" />` : "Photo"}</div>
          <div class="tr-info">
            <span class="k">Student Name:</span><span>${escapeHtml(clean(student.name))}</span>
            <span class="k">Date of Birth:</span><span>${escapeHtml(formatDate(student.date_of_birth))}</span>
            <span class="k">Matricule:</span><span>${escapeHtml(clean(student.matricule || student.admission_number))}</span>
            <span class="k">Sex:</span><span>${escapeHtml(sexLabel(student.sex))}</span>
          </div>
        </div>

        ${cycleTable("FIRST CYCLE (FORM 1 TO FORM 5)", data?.first_cycle)}
        ${cycleTable("SECOND CYCLE (LOWER SIXTH TO UPPER SIXTH)", data?.second_cycle)}

        ${!(data?.first_cycle?.rows?.length || data?.second_cycle?.rows?.length)
          ? `<p style="text-align:center;color:#6b7280;padding:26px 0;font-size:13px">No recorded marks are available yet for this student.</p>`
          : ""}

        <div class="tr-foot">
          <div class="sig"><div class="line"></div>Date</div>
          <div class="sig"><div class="line"></div>Registrar / Principal Signature</div>
        </div>
      </section>
    </div>
  `;
}

export default buildOfficialTranscriptHtml;
