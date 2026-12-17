/**
 * Live previews for Document Settings.
 *
 * Every preview is drawn by the same generator the school's real documents
 * use, with the draft style passed in explicitly, so what the admin sees is
 * what the template and colours will produce. The data is the fictional
 * sample set from `sample-documents/demo-data.ts`, clearly watermarked as
 * sample data, never a real student's record.
 */

import type { ReactNode } from "react";

import type { DocumentStyle, DocumentTypeId } from "@/lib/document-styles";
import * as demo from "@/lib/sample-documents/demo-data";
import { addHtmlWatermark, addPdfWatermark } from "@/lib/sample-documents/watermark";

export type PreviewRender =
  | { kind: "html"; html: string; landscape?: boolean }
  | { kind: "pdf"; url: string }
  | { kind: "card"; node: ReactNode };

export type PreviewLevel = "basic" | "secondary" | "higher";

/** The sample school, with sample official numbers so the official header shows in full. */
const SAMPLE_SCHOOL = {
  ...demo.DEMO_SCHOOL,
  name: "Demo Government High School",
  name_fr: "Lycée de Démonstration",
  region: "Nord-Ouest",
  division: "Mezam",
  founded_year: 2003,
  opening_number: "No. 000/A/000/SAMPLE of 1st September 2004",
  matriculation_number: "SAMPLE/000/00",
  subsystem: "anglophone",
};

/** A sample secondary report with one failing subject, so the red highlighting shows. */
function sampleSecondaryReport() {
  const report: any = demo.secondaryReportTerm2();
  report.school = SAMPLE_SCHOOL;
  report.resumption_date = "2026-04-13";
  report.grades = report.grades.map((g: any) =>
    g.subject_name === "History"
      ? {
          ...g,
          sequence_scores: g.sequence_scores.map((s: any, i: number) => ({ ...s, score: i ? 9 : 8 })),
          average: 8.5,
          total: 8.5 * g.coefficient,
          remark: "Weak",
        }
      : g,
  );
  return report;
}

function samplePrimaryReport() {
  const report: any = demo.primaryReportEn();
  report.school = { ...report.school, ...demo.DEMO_SCHOOL };
  return report;
}

const SAMPLE_LIBRARY = {
  reference: "LIB-SAMPLE-0001",
  request_type: "borrow",
  status: "approved",
  display_status: "issued",
  submitted_at: "2026-02-03T09:00:00Z",
  requester_note: "Sample note - not a real request.",
  school: { name: SAMPLE_SCHOOL.name, motto: SAMPLE_SCHOOL.motto, phone: SAMPLE_SCHOOL.phone, email: SAMPLE_SCHOOL.email },
  book: { title: "Sample Textbook of Mathematics", author: "A. Sample Author", category: "Mathematics", isbn: "000-0-00-000000-0", total_copies: 12, available_copies: 7 },
  requester: { name: "Sample Student One", class_name: "Form 4", admission_number: "DEMO-0001" },
  review: { reviewed_by: "Sample Librarian", reviewed_at: "2026-02-04T10:00:00Z", review_note: "Approved (sample)." },
  loan: { issued_date: "2026-02-04", due_date: "2026-02-18", status: "issued", issued_by: "Sample Librarian" },
  timeline: [
    { event: "Request submitted", at: "2026-02-03T09:00:00Z", by: "Sample Student One" },
    { event: "Approved and issued", at: "2026-02-04T10:00:00Z", by: "Sample Librarian" },
  ],
  generated_at: "2026-02-04T10:05:00Z",
};

function pdf(doc: import("jspdf").jsPDF): PreviewRender {
  return { kind: "pdf", url: URL.createObjectURL(addPdfWatermark(doc).output("blob")) };
}

/** Build the preview of ``type`` in ``style``. */
export async function buildDocumentPreview(
  type: DocumentTypeId,
  style: DocumentStyle,
  level: PreviewLevel,
): Promise<PreviewRender> {
  const { ensureDemoLogo } = await import("@/lib/sample-documents/demo-logo");
  await ensureDemoLogo().catch(() => "");

  switch (type) {
    case "report_card": {
      const { buildCameroonReportCardHtml } = await import("@/lib/cameroon-report-card");
      const report = level === "basic" ? samplePrimaryReport() : sampleSecondaryReport();
      return { kind: "html", html: addHtmlWatermark(buildCameroonReportCardHtml(report, { style })) };
    }
    case "transcript": {
      const { buildOfficialTranscriptHtml } = await import("@/lib/official-transcript");
      const data: any = demo.transcriptData();
      data.school = { ...(data.school || {}), ...SAMPLE_SCHOOL };
      return { kind: "html", html: addHtmlWatermark(buildOfficialTranscriptHtml(data, { style })), landscape: true };
    }
    case "fee_receipt": {
      const { buildFeeReceiptPdf } = await import("@/app/dashboard/fees/fee-receipt");
      return pdf(await buildFeeReceiptPdf(demo.multiItemReceiptData, demo.DEMO_SCHOOL.name, style));
    }
    case "certificate": {
      const { buildHonourRollCertificateHtml } = await import("@/lib/honour-roll-certificate");
      return {
        kind: "html",
        html: addHtmlWatermark(buildHonourRollCertificateHtml(demo.honourRollEntry, demo.DEMO_SCHOOL, { style })),
        landscape: true,
      };
    }
    case "library_document": {
      const { buildRequesterDocumentHtml } = await import("@/lib/library-request-documents");
      return { kind: "html", html: addHtmlWatermark(buildRequesterDocumentHtml(SAMPLE_LIBRARY, { style })) };
    }
    case "official_list": {
      const { buildOfficialTablePdf } = await import("@/lib/pdf-official");
      return pdf(
        await buildOfficialTablePdf({
          title: "Official Examination Results (Sample)",
          school: demo.DEMO_SCHOOL,
          columns: ["No", "Student", "Matricule", "Score", "Total", "%", "Status"],
          rows: demo.examResultRows,
          style,
        }),
      );
    }
    case "id_card": {
      if (level === "basic") {
        const { BasicEducationIdCard, DEFAULT_BASIC_CARD_OPTIONS } = await import("@/components/basic-education-id-card");
        const options = {
          ...DEFAULT_BASIC_CARD_OPTIONS,
          accent: style.template === "school_colour" ? ("school" as const) : ("default" as const),
          schoolColor: style.colors.primary,
        };
        return { kind: "card", node: <BasicEducationIdCard data={demo.basicStudentCard} options={options} /> };
      }
      const { StudentIdCard } = await import("@/components/student-id-card");
      return { kind: "card", node: <StudentIdCard student={demo.classicIdStudent} school={demo.classicIdSchool} style={style} /> };
    }
  }
}
