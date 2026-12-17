"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
  type FormEvent,
  type ReactNode,
  type Ref,
} from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Baby,
  Backpack,
  BookOpen,
  Briefcase,
  Building2,
  Check,
  Clock3,
  CloudUpload,
  CornerDownLeft,
  FileText,
  GraduationCap,
  Landmark,
  Languages,
  ListChecks,
  Loader2,
  Mail,
  MapPin,
  MessageCircle,
  NotebookPen,
  RotateCcw,
  School,
  ShieldCheck,
  Sparkles,
  UserRound,
  Wifi,
  WifiLow,
  WifiOff,
  Wrench,
  X,
  type LucideIcon,
} from "lucide-react";

import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/lib/auth-context";
import { useI18n } from "@/lib/i18n-context";
import { getApiErrorMessage } from "@/lib/api/errors";
import { ordersService } from "@/lib/api/services/orders.service";
import { resolvePlatformLogoUrl } from "@/lib/platform-brand";
import { CAMEROON_REGIONS, findRegion } from "@/lib/cameroon-locations";
import { cn } from "@/lib/utils";
import { COPY, ROLES, fill, type CopyKey, type Lang, type Level } from "./request-copy";

/* ------------------------------------------------------------------------ */
/* Model                                                                     */
/* ------------------------------------------------------------------------ */

type Answers = {
  level: Level | "";
  internet: "good" | "unstable" | "none" | "";
  subsystem: "bilingual" | "anglophone" | "francophone" | "";
  /** Secondary: general / technical / commercial (several). Basic: nursery or primary (one). */
  sections: string[];
  institution: "institute" | "university" | "";
  fullName: string;
  role: string;
  roleOther: string;
  email: string;
  whatsapp: string;
  schoolName: string;
  headName: string;
  /** Optional official facts, printed in the report card header. */
  yearFounded: string;
  openingNumber: string;
  matriculationNumber: string;
  region: string;
  division: string;
  subDivision: string;
  town: string;
  address: string;
  notes: string;
  preferredLanguage: Lang | "";
};

type Attachment = { name: string; size: number; type: string; data: string };

type StepId = "level" | "internet" | "language" | "detail" | "you" | "school" | "location" | "final";
type Screen = "welcome" | "how" | StepId | "done";

const STEPS: StepId[] = ["level", "internet", "language", "detail", "you", "school", "location", "final"];
const CHOICE_STEPS: StepId[] = ["level", "internet", "language", "detail"];

const EMPTY: Answers = {
  level: "",
  internet: "",
  subsystem: "",
  sections: [],
  institution: "",
  fullName: "",
  role: "",
  roleOther: "",
  email: "",
  whatsapp: "",
  schoolName: "",
  headName: "",
  yearFounded: "",
  openingNumber: "",
  matriculationNumber: "",
  region: "",
  division: "",
  subDivision: "",
  town: "",
  address: "",
  notes: "",
  preferredLanguage: "",
};

const DRAFT_KEY = "eduignite_school_request_draft";
const MAX_FILE_BYTES = 5 * 1024 * 1024;
const FILE_TYPES: Record<string, string> = {
  pdf: "application/pdf",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
};
const ACCEPT = [...Object.keys(FILE_TYPES).map((ext) => `.${ext}`), ...Array.from(new Set(Object.values(FILE_TYPES)))].join(",");
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

type Option = { value: string; icon?: LucideIcon; glyph?: string; title: CopyKey; note?: CopyKey };

const LEVEL_OPTIONS: Option[] = [
  { value: "higher", icon: GraduationCap, title: "levelHigher", note: "levelHigherNote" },
  { value: "secondary", icon: School, title: "levelSecondary", note: "levelSecondaryNote" },
  { value: "basic", icon: Backpack, title: "levelBasic", note: "levelBasicNote" },
];
const INTERNET_OPTIONS: Option[] = [
  { value: "good", icon: Wifi, title: "internetGood", note: "internetGoodNote" },
  { value: "unstable", icon: WifiLow, title: "internetUnstable", note: "internetUnstableNote" },
  { value: "none", icon: WifiOff, title: "internetNone", note: "internetNoneNote" },
];
const LANGUAGE_OPTIONS: Option[] = [
  { value: "bilingual", icon: Languages, title: "languageBilingual", note: "languageBilingualNote" },
  { value: "anglophone", glyph: "EN", title: "languageAnglophone", note: "languageAnglophoneNote" },
  { value: "francophone", glyph: "FR", title: "languageFrancophone", note: "languageFrancophoneNote" },
];
const SECTION_OPTIONS: Option[] = [
  { value: "general", icon: BookOpen, title: "sectionGeneral", note: "sectionGeneralNote" },
  { value: "technical", icon: Wrench, title: "sectionTechnical", note: "sectionTechnicalNote" },
  { value: "commercial", icon: Briefcase, title: "sectionCommercial", note: "sectionCommercialNote" },
];
const NURSERY_OPTIONS: Option[] = [
  { value: "nursery", icon: Baby, title: "nurseryNursery", note: "nurseryNurseryNote" },
  { value: "primary", icon: NotebookPen, title: "nurseryPrimary", note: "nurseryPrimaryNote" },
];
const INSTITUTION_OPTIONS: Option[] = [
  { value: "institute", icon: Building2, title: "institutionInstitute", note: "institutionInstituteNote" },
  { value: "university", icon: Landmark, title: "institutionUniversity", note: "institutionUniversityNote" },
];

/** Secondary schools are general, technical (technical and/or commercial) or both. */
function schoolTypeFor(sections: string[]): string {
  const general = sections.includes("general");
  const technical = sections.includes("technical") || sections.includes("commercial");
  if (general && technical) return "mixed";
  return technical ? "technical" : "general";
}

function digitsIn(value: string): number {
  return (value.match(/\d/g) || []).length;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function isStep(screen: Screen): screen is StepId {
  return (STEPS as string[]).includes(screen);
}

/* ------------------------------------------------------------------------ */
/* Page                                                                      */
/* ------------------------------------------------------------------------ */

export default function SchoolAccountRequestPage() {
  const { platformSettings } = useAuth();
  const { language, setLanguage } = useI18n();
  const { toast } = useToast();
  const lang: Lang = language === "fr" ? "fr" : "en";
  const t = useCallback((key: CopyKey) => COPY[key][lang], [lang]);

  const [screen, setScreen] = useState<Screen>("welcome");
  const [direction, setDirection] = useState<1 | -1>(1);
  const [furthest, setFurthest] = useState(0);
  const [answers, setAnswers] = useState<Answers>(EMPTY);
  const [attachment, setAttachment] = useState<Attachment | null>(null);
  const [readingFile, setReadingFile] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [consent, setConsent] = useState(false);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [draft, setDraft] = useState<{ answers: Answers; screen: StepId; furthest: number } | null>(null);
  const [source, setSource] = useState("direct");
  // Whoever invited this school, when it came by an invitation link. Kept as
  // its own field so the introduction is counted.
  const [referralCode, setReferralCode] = useState("");

  const answersRef = useRef(answers);
  answersRef.current = answers;
  const advanceTimer = useRef<number | null>(null);
  const headingRef = useRef<HTMLHeadingElement | null>(null);
  const firstRender = useRef(true);

  const platformLogo = resolvePlatformLogoUrl(platformSettings.logo);
  const platformName = platformSettings.name || "EduIgnite";
  const stepIndex = isStep(screen) ? STEPS.indexOf(screen) : -1;

  /* ---- Arrival: referral, source and any unfinished draft ---- */
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    // Prefer the code on this link; otherwise a partner code captured on an
    // earlier /?ref= visit (stored by ReferralCapture).
    let ref = (params.get("ref") || "").trim().toUpperCase();
    if (!ref) {
      try { ref = (localStorage.getItem("eduignite_ref") || "").trim().toUpperCase(); } catch { /* ignore */ }
    }
    setReferralCode(ref);
    setSource(params.get("source") || (ref ? "referral" : "direct"));

    try {
      const raw = localStorage.getItem(DRAFT_KEY);
      if (raw) {
        const saved = JSON.parse(raw) as { answers?: Partial<Answers>; screen?: string; furthest?: number };
        const restored = { ...EMPTY, ...(saved.answers || {}) };
        if (!Array.isArray(restored.sections)) restored.sections = [];
        const savedScreen = STEPS.includes(saved.screen as StepId) ? (saved.screen as StepId) : "level";
        if (restored.level) {
          setDraft({ answers: restored, screen: savedScreen, furthest: Math.max(0, Math.min(saved.furthest ?? 0, STEPS.length - 1)) });
        }
      }
    } catch { /* a broken draft is simply ignored */ }
  }, []);

  /* ---- Keep the draft on this device while a request is in progress ---- */
  useEffect(() => {
    if (!isStep(screen)) return;
    try {
      localStorage.setItem(DRAFT_KEY, JSON.stringify({ answers, screen, furthest }));
    } catch { /* storage full or blocked: the flow still works */ }
  }, [answers, screen, furthest]);

  /* ---- Each new screen starts at the top, with its title announced ---- */
  useEffect(() => {
    if (firstRender.current) { firstRender.current = false; return; }
    window.scrollTo({ top: 0, behavior: "smooth" });
    const field = document.querySelector<HTMLElement>("[data-first-field]");
    if (field && window.matchMedia("(pointer: fine)").matches) field.focus({ preventScroll: true });
    else headingRef.current?.focus({ preventScroll: true });
  }, [screen]);

  useEffect(() => () => { if (advanceTimer.current) window.clearTimeout(advanceTimer.current); }, []);

  const go = useCallback((next: Screen, dir: 1 | -1) => {
    if (advanceTimer.current) { window.clearTimeout(advanceTimer.current); advanceTimer.current = null; }
    setError("");
    setDirection(dir);
    setScreen(next);
    if (isStep(next)) setFurthest((value) => Math.max(value, STEPS.indexOf(next)));
  }, []);

  const update = useCallback(<K extends keyof Answers>(key: K, value: Answers[K]) => {
    setError("");
    setAnswers((previous) => ({ ...previous, [key]: value }));
  }, []);

  /** The first problem with a step's answers, or null when it is complete. */
  const problemWith = useCallback((step: StepId, a: Answers): CopyKey | null => {
    switch (step) {
      case "level":
        return a.level ? null : "errLevel";
      case "internet":
        return a.internet ? null : "errChoice";
      case "language":
        return a.subsystem ? null : "errChoice";
      case "detail":
        if (a.level === "higher") return a.institution ? null : "errChoice";
        if (a.level === "secondary") return a.sections.length ? null : "errSections";
        return a.sections.length ? null : "errChoice";
      case "you":
        if (![a.fullName, a.role, a.email, a.whatsapp].every((v) => v.trim())) return "errFields";
        if (a.role === "other" && !a.roleOther.trim()) return "errFields";
        if (!EMAIL_RE.test(a.email.trim())) return "errEmail";
        if (digitsIn(a.whatsapp) < 8 || digitsIn(a.whatsapp) > 15 || /[^\d\s+().-]/.test(a.whatsapp)) return "errPhone";
        return null;
      case "school": {
        if (![a.schoolName, a.headName].every((v) => v.trim())) return "errFields";
        const year = a.yearFounded.trim();
        if (year && !(/^\d{4}$/.test(year) && Number(year) >= 1800 && Number(year) <= new Date().getFullYear())) return "errYear";
        return null;
      }
      case "location":
        return [a.region, a.division, a.subDivision, a.town, a.address].every((v) => v.trim()) ? null : "errFields";
      case "final":
        return null;
    }
  }, []);

  const goNext = useCallback(() => {
    if (!isStep(screen)) return;
    const problem = problemWith(screen, answersRef.current);
    if (problem) { setError(COPY[problem][lang]); return; }
    const index = STEPS.indexOf(screen);
    if (index < STEPS.length - 1) go(STEPS[index + 1], 1);
  }, [screen, problemWith, go, lang]);

  const goBack = useCallback(() => {
    if (screen === "how") return go("welcome", -1);
    if (!isStep(screen)) return;
    const index = STEPS.indexOf(screen);
    go(index === 0 ? "how" : STEPS[index - 1], -1);
  }, [screen, go]);

  /** Single-choice answers move on by themselves, after a beat so the choice is seen. */
  const chooseAndAdvance = useCallback((apply: () => void) => {
    apply();
    if (advanceTimer.current) window.clearTimeout(advanceTimer.current);
    advanceTimer.current = window.setTimeout(() => {
      advanceTimer.current = null;
      goNext();
    }, 320);
  }, [goNext]);

  const chooseLevel = (value: Level) => {
    chooseAndAdvance(() => setAnswers((previous) => {
      if (previous.level === value) return previous;
      // Sections, institution type and roles all depend on the level.
      return { ...previous, level: value, sections: [], institution: "", role: "", roleOther: "" };
    }));
    setError("");
  };

  const toggleSection = (value: string) => {
    setError("");
    setAnswers((previous) => ({
      ...previous,
      sections: previous.sections.includes(value)
        ? previous.sections.filter((item) => item !== value)
        : [...previous.sections, value],
    }));
  };

  /* ---- The options shown by the current choice step ---- */
  const choice = useMemo(() => {
    const a = answers;
    switch (screen) {
      case "level":
        return { options: LEVEL_OPTIONS, multi: false, tiles: true, selected: [a.level], pick: (v: string) => chooseLevel(v as Level) };
      case "internet":
        return { options: INTERNET_OPTIONS, multi: false, tiles: false, selected: [a.internet], pick: (v: string) => chooseAndAdvance(() => update("internet", v as Answers["internet"])) };
      case "language":
        return { options: LANGUAGE_OPTIONS, multi: false, tiles: false, selected: [a.subsystem], pick: (v: string) => chooseAndAdvance(() => update("subsystem", v as Answers["subsystem"])) };
      case "detail":
        if (a.level === "secondary") return { options: SECTION_OPTIONS, multi: true, tiles: false, selected: a.sections, pick: toggleSection };
        if (a.level === "higher") return { options: INSTITUTION_OPTIONS, multi: false, tiles: true, selected: [a.institution], pick: (v: string) => chooseAndAdvance(() => update("institution", v as Answers["institution"])) };
        return { options: NURSERY_OPTIONS, multi: false, tiles: true, selected: a.sections, pick: (v: string) => chooseAndAdvance(() => update("sections", [v])) };
      default:
        return null;
    }
    // chooseLevel and toggleSection only use stable setters and chooseAndAdvance.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [screen, answers, chooseAndAdvance, update]);

  /* ---- Keyboard: A–D pick an option, Enter moves on ---- */
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (target && (target.closest("input, textarea, select, [role='combobox'], [role='listbox'], [contenteditable='true']"))) return;
      if (choice && /^[a-d]$/i.test(event.key)) {
        const option = choice.options["abcd".indexOf(event.key.toLowerCase())];
        if (option) { event.preventDefault(); choice.pick(option.value); }
        return;
      }
      if (event.key === "Enter" && isStep(screen) && screen !== "final" && !(target && target.closest("button, a"))) {
        event.preventDefault();
        goNext();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [choice, screen, goNext]);

  /* ---- Document upload ---- */
  const acceptFile = (file: File | undefined | null) => {
    if (!file) return;
    setError("");
    const ext = file.name.split(".").pop()?.toLowerCase() || "";
    const mime = Object.values(FILE_TYPES).includes(file.type) ? file.type : FILE_TYPES[ext];
    if (!mime) { setError(t("errFileType")); return; }
    if (file.size > MAX_FILE_BYTES) { setError(t("errFileSize")); return; }
    setReadingFile(true);
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === "string" ? reader.result : "";
      const payload = result.slice(result.indexOf(",") + 1);
      setReadingFile(false);
      if (!payload) { setError(t("errFileRead")); return; }
      // Rebuilt with the type we resolved: some browsers report Word files with no type at all.
      setAttachment({ name: file.name, size: file.size, type: mime, data: `data:${mime};base64,${payload}` });
    };
    reader.onerror = () => { setReadingFile(false); setError(t("errFileRead")); };
    reader.readAsDataURL(file);
  };

  const onDrop = (event: DragEvent<HTMLLabelElement>) => {
    event.preventDefault();
    setDragging(false);
    acceptFile(event.dataTransfer.files?.[0]);
  };

  /* ---- Submit ---- */
  const submit = async () => {
    const a = answersRef.current;
    for (const step of STEPS) {
      const problem = problemWith(step, a);
      if (problem) { go(step, -1); window.setTimeout(() => setError(COPY[problem][lang]), 0); return; }
    }
    if (!consent) { setError(t("errConsent")); return; }
    setSubmitting(true);
    setError("");
    const note = a.notes.trim();
    const sourceLine = `Request source: ${source}.`;
    try {
      await ordersService.createOrder({
        full_name: a.fullName.trim(),
        occupation: a.role === "other" ? a.roleOther.trim() : a.role,
        school_name: a.schoolName.trim(),
        whatsapp_number: a.whatsapp.trim(),
        email: a.email.trim(),
        region: a.region,
        division: a.division,
        sub_division: a.subDivision,
        town: a.town.trim(),
        address: a.address.trim(),
        principal_name: a.headName.trim(),
        year_founded: a.yearFounded.trim() ? Number(a.yearFounded.trim()) : null,
        opening_number: a.level === "higher" ? "" : a.openingNumber.trim(),
        matriculation_number: a.level === "higher" ? "" : a.matriculationNumber.trim(),
        education_category: a.level,
        school_type: a.level === "secondary" ? schoolTypeFor(a.sections) : undefined,
        subsystem: a.subsystem,
        internet_access: a.internet,
        sections: a.level === "higher" ? [] : a.sections,
        institution_type: a.level === "higher" ? a.institution : "",
        preferred_language: a.preferredLanguage || lang,
        message: note ? `${note}\n\n${sourceLine}` : sourceLine,
        referral_code: referralCode,
        document: attachment?.data,
        document_name: attachment?.name,
      });
      try { localStorage.removeItem(DRAFT_KEY); } catch { /* ignore */ }
      go("done", 1);
    } catch (err) {
      const message = getApiErrorMessage(err, t("errSubmit"));
      setError(message);
      toast({ variant: "destructive", title: t("submitFailed"), description: message });
    } finally {
      setSubmitting(false);
    }
  };

  const onFormSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (screen === "final") void submit();
    else goNext();
  };

  const startFresh = () => {
    try { localStorage.removeItem(DRAFT_KEY); } catch { /* ignore */ }
    setDraft(null);
    setAnswers(EMPTY);
    setAttachment(null);
    setConsent(false);
    setFurthest(0);
  };

  const resumeDraft = () => {
    if (!draft) return;
    setAnswers(draft.answers);
    setFurthest(draft.furthest);
    setDraft(null);
    go(draft.screen, 1);
  };

  const pickLanguage = (value: Lang) => {
    setLanguage(value);
    setAnswers((previous) => ({ ...previous, preferredLanguage: value }));
    go("level", 1);
  };

  /* ---- Human-readable answers, for the recap rail and the thank-you card ---- */
  const labelOf = (options: Option[], value: string) => {
    const option = options.find((item) => item.value === value);
    return option ? t(option.title) : "";
  };
  const region = findRegion(answers.region);
  const sectionsText = answers.level === "higher"
    ? labelOf(INSTITUTION_OPTIONS, answers.institution)
    : answers.sections.map((value) => labelOf(answers.level === "secondary" ? SECTION_OPTIONS : NURSERY_OPTIONS, value)).filter(Boolean).join(", ");
  const roleLabel = answers.role === "other"
    ? answers.roleOther
    : (ROLES[answers.level || "secondary"].find((role) => role.value === answers.role)?.[lang] || "");
  const locationText = [answers.town, region ? region[lang] : ""].filter(Boolean).join(", ");
  const detailLabel: CopyKey = answers.level === "higher" ? "stepInstitution" : answers.level === "basic" ? "stepNursery" : "stepSections";

  const recap: { step: StepId; label: CopyKey; icon: LucideIcon; value: string }[] = [
    { step: "level", label: "stepLevel", icon: School, value: labelOf(LEVEL_OPTIONS, answers.level) },
    { step: "internet", label: "stepInternet", icon: Wifi, value: labelOf(INTERNET_OPTIONS, answers.internet) },
    { step: "language", label: "stepLanguage", icon: Languages, value: labelOf(LANGUAGE_OPTIONS, answers.subsystem) },
    { step: "detail", label: detailLabel, icon: ListChecks, value: sectionsText },
    { step: "you", label: "stepYou", icon: UserRound, value: [answers.fullName, roleLabel].filter((v) => v.trim()).join(" · ") },
    { step: "school", label: "stepSchool", icon: Building2, value: answers.schoolName },
    { step: "location", label: "stepLocation", icon: MapPin, value: locationText },
    { step: "final", label: "stepFinal", icon: FileText, value: attachment?.name || "" },
  ];

  const headLabel: CopyKey = answers.level === "basic" ? "headBasic" : answers.level === "higher" ? "headHigher" : "headSecondary";
  const roles = ROLES[answers.level || "secondary"];
  const divisions = region ? Object.keys(region.divisions) : [];
  const subDivisions = region && answers.division ? region.divisions[answers.division] || [] : [];

  const enter = cn(
    "motion-safe:animate-in motion-safe:fade-in motion-safe:duration-500 motion-safe:ease-out",
    direction > 0 ? "motion-safe:slide-in-from-right-8" : "motion-safe:slide-in-from-left-8",
  );

  /* ------------------------------------------------------------------ */
  /* Render                                                              */
  /* ------------------------------------------------------------------ */

  return (
    <main
      data-eduignite-i18n-ignore="true"
      lang={lang}
      className="relative isolate min-h-[100dvh] overflow-hidden text-[#0B1F33]"
    >
      <Backdrop />

      {/* ---- Header ---- */}
      <header className="relative z-10">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-4 sm:px-6 lg:px-8">
          <Link href="/" className="flex min-w-0 items-center gap-3">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#264D73] p-2 shadow-[0_10px_24px_-12px_rgba(38,77,115,0.9)]">
              <img src={platformLogo} alt={`${platformName} logo`} className="h-full w-full object-contain" />
            </span>
            <span className="min-w-0">
              <span className="block truncate text-lg font-black text-[#264D73]">{platformName}</span>
              <span className="block text-[10px] font-black uppercase tracking-[0.22em] text-slate-500">{t("brandTag")}</span>
            </span>
          </Link>
          <div className="flex items-center gap-2">
            <div
              role="group"
              aria-label="Language / Langue"
              className="flex rounded-full border border-[#264D73]/12 bg-white/80 p-1 shadow-[0_1px_2px_rgba(18,49,77,0.04),0_8px_24px_-12px_rgba(18,49,77,0.25)] backdrop-blur"
            >
              {(["en", "fr"] as Lang[]).map((code) => (
                <button
                  key={code}
                  type="button"
                  aria-pressed={lang === code}
                  onClick={() => setLanguage(code)}
                  className={cn(
                    "rounded-full px-3 py-1 text-xs font-black uppercase tracking-wider transition-colors",
                    lang === code ? "bg-[#264D73] text-white" : "text-[#264D73]/70 hover:text-[#264D73]",
                  )}
                >
                  {code}
                </button>
              ))}
            </div>
            <Link
              href="/"
              aria-label={t("close")}
              className="flex h-9 w-9 items-center justify-center rounded-full border border-[#264D73]/12 bg-white/80 text-[#264D73] backdrop-blur transition-colors hover:bg-white"
            >
              <X className="h-4 w-4" />
            </Link>
          </div>
        </div>
      </header>

      <section className="relative z-10 mx-auto w-full max-w-6xl px-4 pb-16 pt-4 sm:px-6 sm:pt-8 lg:px-8">
        {/* ================= Welcome ================= */}
        {screen === "welcome" ? (
          <div key="welcome" className={cn("mx-auto max-w-3xl text-center", enter)}>
            <span className="inline-flex items-center gap-2.5 rounded-full border border-[#264D73]/12 bg-white/80 py-1.5 pl-2 pr-4 text-[13px] font-semibold text-[#264D73] shadow-[0_1px_2px_rgba(18,49,77,0.04),0_8px_24px_-12px_rgba(18,49,77,0.25)] backdrop-blur">
              <span className="relative flex h-6 w-6 items-center justify-center rounded-full bg-[#67D0E4]/20">
                <span className="absolute inline-flex h-2 w-2 rounded-full bg-[#22B8CF] opacity-60 motion-safe:animate-ping" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-[#22B8CF]" />
              </span>
              {t("welcomeChip")}
            </span>

            <h1
              ref={headingRef}
              tabIndex={-1}
              className="mt-8 font-display text-[2.8rem] font-normal leading-[1.02] tracking-[-0.02em] outline-none sm:text-6xl lg:text-7xl"
            >
              {t("welcomeTitleA")}{" "}
              <span className="relative whitespace-nowrap italic">
                <span className="bg-gradient-to-br from-[#264D73] via-[#2f6d99] to-[#1A7F9C] bg-clip-text text-transparent">
                  {t("welcomeTitleB")}
                </span>
                <svg className="absolute -bottom-2 left-0 h-[0.4em] w-full text-[#67D0E4]" viewBox="0 0 200 16" preserveAspectRatio="none" fill="none" aria-hidden>
                  <path d="M2 11c38-6 78-8 120-6 26 1 50 4 76 7" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" opacity="0.55" />
                </svg>
              </span>
            </h1>

            <p className="mx-auto mt-8 max-w-xl text-[1.0625rem] leading-[1.75] text-slate-600 sm:text-lg">{t("welcomeLead")}</p>

            {draft ? (
              <div className="mx-auto mt-8 flex max-w-xl flex-col items-center gap-3 rounded-2xl border border-[#67D0E4]/40 bg-white/85 p-4 text-left shadow-[0_18px_40px_-28px_rgba(18,49,77,0.5)] backdrop-blur sm:flex-row">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#67D0E4]/20 text-[#1A7F9C]">
                  <RotateCcw className="h-5 w-5" />
                </span>
                <p className="flex-1 text-sm font-semibold text-[#12314d]">{t("draftFound")}</p>
                <div className="flex gap-2">
                  <button type="button" onClick={startFresh} className="rounded-full px-3 py-2 text-xs font-black text-slate-500 hover:text-[#264D73]">
                    {t("draftDiscard")}
                  </button>
                  <button type="button" onClick={resumeDraft} className="rounded-full bg-[#264D73] px-4 py-2 text-xs font-black text-white hover:bg-[#1d3d5c]">
                    {t("draftResume")}
                  </button>
                </div>
              </div>
            ) : null}

            <div className="mt-10 flex justify-center">
              <button
                type="button"
                onClick={() => { setDraft(null); go("how", 1); }}
                className="group relative inline-flex h-16 items-center gap-3 rounded-full bg-[#264D73] pl-7 pr-2 text-base font-black text-white shadow-[0_24px_48px_-20px_rgba(38,77,115,0.85)] transition-all hover:-translate-y-0.5 hover:bg-[#1d3d5c] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#67D0E4]/50 sm:text-lg"
              >
                <Sparkles className="h-5 w-5 text-[#67D0E4]" aria-hidden />
                {t("hostCta")}
                <span className="ml-2 flex h-12 w-12 items-center justify-center rounded-full bg-white/12 transition-transform group-hover:translate-x-1">
                  <ArrowRight className="h-5 w-5" aria-hidden />
                </span>
              </button>
            </div>

            <ul className="mt-8 flex flex-wrap items-center justify-center gap-x-6 gap-y-3 text-sm font-semibold text-slate-600">
              {([[Clock3, "factTime"], [ListChecks, "factQuestions"], [ShieldCheck, "factReview"]] as [LucideIcon, CopyKey][]).map(([Icon, key]) => (
                <li key={key} className="inline-flex items-center gap-2">
                  <Icon className="h-4 w-4 text-[#22B8CF]" aria-hidden />
                  {t(key)}
                </li>
              ))}
            </ul>

            <div className="mx-auto mt-14 grid max-w-2xl gap-3 sm:grid-cols-3">
              {LEVEL_OPTIONS.slice().reverse().map((option, index) => {
                const Icon = option.icon ?? School;
                return (
                  <div
                    key={option.value}
                    className="rounded-2xl border border-white/70 bg-white/60 p-4 text-left shadow-[0_18px_40px_-30px_rgba(18,49,77,0.6)] backdrop-blur motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-4 motion-safe:fill-mode-backwards"
                    style={{ animationDelay: `${200 + index * 120}ms`, animationDuration: "700ms" }}
                  >
                    <Icon className="h-5 w-5 text-[#264D73]" aria-hidden />
                    <p className="mt-3 text-sm font-black text-[#0B1F33]">{t(option.title)}</p>
                    <p className="text-xs text-slate-500">{option.note ? t(option.note) : null}</p>
                  </div>
                );
              })}
            </div>

            <p className="mt-10 text-sm text-slate-500">
              {t("haveAccount")}{" "}
              <Link href="/login" className="font-black text-[#264D73] hover:underline">{t("signIn")}</Link>
            </p>
          </div>
        ) : null}

        {/* ================= How it works ================= */}
        {screen === "how" ? (
          <div key="how" className={cn("mx-auto max-w-3xl", enter)}>
            <Panel>
              <p className="text-xs font-black uppercase tracking-[0.2em] text-[#1A7F9C]">{t("howEyebrow")}</p>
              <h1 ref={headingRef} tabIndex={-1} className="mt-3 font-display text-4xl font-normal leading-tight tracking-[-0.01em] outline-none sm:text-5xl">
                {t("howTitle")}
              </h1>
              <p className="mt-4 max-w-2xl text-base leading-7 text-slate-600">{t("howLead")}</p>

              <ol className="mt-8 grid gap-4 sm:grid-cols-3">
                {([[ "how1Title", "how1Body", NotebookPen ], [ "how2Title", "how2Body", ShieldCheck ], [ "how3Title", "how3Body", Mail ]] as [CopyKey, CopyKey, LucideIcon][]).map(([title, body, Icon], index) => (
                  <li key={title} className="relative rounded-2xl border border-[#264D73]/10 bg-gradient-to-b from-white to-[#F3F9FD] p-5">
                    <div className="flex items-center justify-between">
                      <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#264D73] text-white">
                        <Icon className="h-5 w-5" aria-hidden />
                      </span>
                      <span className="font-display text-4xl leading-none text-[#264D73]/15">{index + 1}</span>
                    </div>
                    <p className="mt-4 text-base font-black">{t(title)}</p>
                    <p className="mt-1 text-sm leading-6 text-slate-600">{t(body)}</p>
                  </li>
                ))}
              </ol>

              <div className="mt-10 rounded-2xl bg-[#0B1F33] p-5 text-white sm:p-6">
                <p className="text-sm font-black">{t("chooseLanguage")}</p>
                <div className="mt-4 grid gap-3 sm:grid-cols-2">
                  {([["en", "requestEn"], ["fr", "requestFr"]] as [Lang, CopyKey][]).map(([code, key]) => (
                    <button
                      key={code}
                      type="button"
                      onClick={() => pickLanguage(code)}
                      className="group flex items-center gap-3 rounded-xl border border-white/15 bg-white/5 p-3 text-left transition-all hover:-translate-y-0.5 hover:border-[#67D0E4] hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#67D0E4]"
                    >
                      <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#67D0E4] text-xs font-black text-[#0B1F33]">{code.toUpperCase()}</span>
                      <span className="flex-1 text-base font-black">{t(key)}</span>
                      <ArrowRight className="h-4 w-4 opacity-60 transition-transform group-hover:translate-x-1" aria-hidden />
                    </button>
                  ))}
                </div>
              </div>

              <div className="mt-6">
                <button type="button" onClick={goBack} className="inline-flex items-center gap-2 rounded-full px-2 py-2 text-sm font-black text-slate-500 hover:text-[#264D73]">
                  <ArrowLeft className="h-4 w-4" aria-hidden /> {t("back")}
                </button>
              </div>
            </Panel>
          </div>
        ) : null}

        {/* ================= Questions ================= */}
        {isStep(screen) ? (
          <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_300px]">
            <div key={screen} className={enter}>
              <Panel>
                <form onSubmit={onFormSubmit} noValidate>
                  {/* Progress */}
                  <div className="flex items-center justify-between gap-4">
                    <p className="text-xs font-black uppercase tracking-[0.2em] text-[#1A7F9C]">
                      {fill(t("questionOf"), { n: stepIndex + 1, total: STEPS.length })}
                    </p>
                    <p className="text-xs font-bold tabular-nums text-slate-400">{Math.round(((stepIndex + 1) / STEPS.length) * 100)}%</p>
                  </div>
                  <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-[#264D73]/8" aria-hidden>
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-[#264D73] via-[#2f6d99] to-[#22B8CF] transition-[width] duration-700 ease-out"
                      style={{ width: `${((stepIndex + 1) / STEPS.length) * 100}%` }}
                    />
                  </div>

                  <StepHeading
                    headingRef={headingRef}
                    eyebrow={t(
                      screen === "level" ? "levelEyebrow"
                        : screen === "internet" ? "internetEyebrow"
                          : screen === "language" ? "languageEyebrow"
                            : screen === "detail" ? (answers.level === "higher" ? "institutionEyebrow" : answers.level === "basic" ? "nurseryEyebrow" : "sectionsEyebrow")
                              : screen === "you" ? "youEyebrow"
                                : screen === "school" ? "schoolEyebrow"
                                  : screen === "location" ? "locationEyebrow"
                                    : "finalEyebrow",
                    )}
                    title={t(
                      screen === "level" ? "levelTitle"
                        : screen === "internet" ? "internetTitle"
                          : screen === "language" ? "languageTitle"
                            : screen === "detail" ? (answers.level === "higher" ? "institutionTitle" : answers.level === "basic" ? "nurseryTitle" : "sectionsTitle")
                              : screen === "you" ? "youTitle"
                                : screen === "school" ? "schoolTitle"
                                  : screen === "location" ? "locationTitle"
                                    : "finalTitle",
                    )}
                    lead={
                      screen === "internet" ? t("internetLead")
                        : screen === "you" ? t("youLead")
                          : screen === "detail" && answers.level === "secondary" ? t("multiHint")
                            : CHOICE_STEPS.includes(screen) ? t("chooseHint") : undefined
                    }
                  />

                  {/* Choice steps */}
                  {choice ? (
                    <div
                      role={choice.multi ? "group" : "radiogroup"}
                      aria-labelledby="step-title"
                      className={cn("mt-8 grid gap-3", choice.tiles ? (choice.options.length === 3 ? "sm:grid-cols-3" : "sm:grid-cols-2") : "")}
                    >
                      {choice.options.map((option, index) => (
                        <OptionCard
                          key={option.value}
                          option={option}
                          title={t(option.title)}
                          note={option.note ? t(option.note) : undefined}
                          hint={"ABCD"[index]}
                          multi={choice.multi}
                          tile={choice.tiles}
                          selected={choice.selected.includes(option.value)}
                          onPick={() => choice.pick(option.value)}
                          delay={index * 70}
                        />
                      ))}
                    </div>
                  ) : null}

                  {screen === "detail" && answers.level === "basic" ? (
                    <p className="mt-5 flex gap-3 rounded-2xl border border-[#67D0E4]/40 bg-[#67D0E4]/10 p-4 text-sm leading-6 text-[#12314d]">
                      <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-[#1A7F9C]" aria-hidden />
                      {t("nurseryOwnerNote")}
                    </p>
                  ) : null}

                  {/* About you */}
                  {screen === "you" ? (
                    <div className="mt-8 grid gap-5 sm:grid-cols-2">
                      <Field label={t("fullName")} htmlFor="full-name" className="sm:col-span-2">
                        <Input id="full-name" data-first-field autoComplete="name" value={answers.fullName} placeholder={t("fullNamePh")} onChange={(e) => update("fullName", e.target.value)} className={inputClass} />
                      </Field>
                      <Field label={t("role")} htmlFor="role" className={answers.role === "other" ? "" : "sm:col-span-2"}>
                        <Select value={answers.role} onValueChange={(value) => update("role", value)}>
                          <SelectTrigger id="role" className={inputClass}><SelectValue placeholder={t("rolePh")} /></SelectTrigger>
                          <SelectContent data-eduignite-i18n-ignore="true">
                            {roles.map((role) => <SelectItem key={role.value} value={role.value}>{role[lang]}</SelectItem>)}
                          </SelectContent>
                        </Select>
                      </Field>
                      {answers.role === "other" ? (
                        <Field label={t("roleOther")} htmlFor="role-other">
                          <Input id="role-other" autoFocus value={answers.roleOther} onChange={(e) => update("roleOther", e.target.value)} className={inputClass} />
                        </Field>
                      ) : null}
                      <Field label={t("email")} htmlFor="email" hint={t("emailNote")}>
                        <Input id="email" type="email" inputMode="email" autoComplete="email" value={answers.email} placeholder={t("emailPh")} onChange={(e) => update("email", e.target.value)} className={inputClass} />
                      </Field>
                      <Field label={t("whatsapp")} htmlFor="whatsapp">
                        <div className="relative">
                          <MessageCircle className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-[#22B8CF]" aria-hidden />
                          <Input id="whatsapp" type="tel" inputMode="tel" autoComplete="tel" value={answers.whatsapp} placeholder={t("whatsappPh")} onChange={(e) => update("whatsapp", e.target.value)} className={cn(inputClass, "pl-10")} />
                        </div>
                      </Field>
                    </div>
                  ) : null}

                  {/* About the school */}
                  {screen === "school" ? (
                    <div className="mt-8 grid gap-5">
                      <Field label={t("schoolName")} htmlFor="school-name">
                        <Input id="school-name" data-first-field autoComplete="organization" value={answers.schoolName} placeholder={t("schoolNamePh")} onChange={(e) => update("schoolName", e.target.value)} className={inputClass} />
                      </Field>
                      <Field label={t(headLabel)} htmlFor="head-name">
                        <Input id="head-name" value={answers.headName} placeholder={t("headPh")} onChange={(e) => update("headName", e.target.value)} className={inputClass} />
                      </Field>
                      <Field label={t("creationYear")} htmlFor="year-founded">
                        <Input id="year-founded" inputMode="numeric" maxLength={4} value={answers.yearFounded} placeholder={t("creationYearPh")} onChange={(e) => update("yearFounded", e.target.value.replace(/\D/g, "").slice(0, 4))} className={inputClass} />
                      </Field>
                      {answers.level !== "higher" ? (
                        <>
                          <Field label={t("openingNumber")} htmlFor="opening-number">
                            <Input id="opening-number" value={answers.openingNumber} placeholder={t("openingNumberPh")} onChange={(e) => update("openingNumber", e.target.value)} className={inputClass} />
                          </Field>
                          <Field label={t("matriculationNumber")} htmlFor="matriculation-number" hint={t("officialNumbersHint")}>
                            <Input id="matriculation-number" value={answers.matriculationNumber} placeholder={t("matriculationNumberPh")} onChange={(e) => update("matriculationNumber", e.target.value)} className={inputClass} />
                          </Field>
                        </>
                      ) : null}
                    </div>
                  ) : null}

                  {/* Location */}
                  {screen === "location" ? (
                    <div className="mt-8 grid gap-5 sm:grid-cols-2">
                      <Field label={t("region")} htmlFor="region" className="sm:col-span-2">
                        <Select
                          value={answers.region}
                          onValueChange={(value) => { setError(""); setAnswers((p) => ({ ...p, region: value, division: "", subDivision: "" })); }}
                        >
                          <SelectTrigger id="region" className={inputClass}><SelectValue placeholder={t("regionPh")} /></SelectTrigger>
                          <SelectContent data-eduignite-i18n-ignore="true" className="max-h-72">
                            {CAMEROON_REGIONS.map((item) => <SelectItem key={item.value} value={item.value}>{item[lang]}</SelectItem>)}
                          </SelectContent>
                        </Select>
                      </Field>
                      <Field label={t("division")} htmlFor="division">
                        <Select
                          value={answers.division}
                          disabled={!region}
                          onValueChange={(value) => { setError(""); setAnswers((p) => ({ ...p, division: value, subDivision: "" })); }}
                        >
                          <SelectTrigger id="division" className={inputClass}>
                            <SelectValue placeholder={region ? t("divisionPh") : t("pickRegionFirst")} />
                          </SelectTrigger>
                          <SelectContent data-eduignite-i18n-ignore="true" className="max-h-72">
                            {divisions.map((name) => <SelectItem key={name} value={name}>{name}</SelectItem>)}
                          </SelectContent>
                        </Select>
                      </Field>
                      <Field label={t("subDivision")} htmlFor="sub-division">
                        <Select value={answers.subDivision} disabled={!answers.division} onValueChange={(value) => update("subDivision", value)}>
                          <SelectTrigger id="sub-division" className={inputClass}>
                            <SelectValue placeholder={answers.division ? t("subDivisionPh") : t("pickDivisionFirst")} />
                          </SelectTrigger>
                          <SelectContent data-eduignite-i18n-ignore="true" className="max-h-72">
                            {subDivisions.map((name) => <SelectItem key={name} value={name}>{name}</SelectItem>)}
                          </SelectContent>
                        </Select>
                      </Field>
                      <Field label={t("town")} htmlFor="town">
                        <Input id="town" autoComplete="address-level2" value={answers.town} placeholder={t("townPh")} onChange={(e) => update("town", e.target.value)} className={inputClass} />
                      </Field>
                      <Field label={t("address")} htmlFor="address">
                        <Input id="address" autoComplete="street-address" value={answers.address} placeholder={t("addressPh")} onChange={(e) => update("address", e.target.value)} className={inputClass} />
                      </Field>
                    </div>
                  ) : null}

                  {/* Final */}
                  {screen === "final" ? (
                    <div className="mt-8 grid gap-6">
                      <div>
                        <p className="text-sm font-black text-[#12314d]">{t("documentLabel")}</p>
                        <p className="mt-1 text-sm leading-6 text-slate-500">{t("documentLead")}</p>
                        {attachment ? (
                          <div className="mt-3 flex items-center gap-3 rounded-2xl border border-[#22B8CF]/50 bg-[#67D0E4]/10 p-4">
                            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#264D73] text-white">
                              <FileText className="h-5 w-5" aria-hidden />
                            </span>
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-sm font-black">{attachment.name}</span>
                              <span className="block text-xs text-slate-500">{formatBytes(attachment.size)}</span>
                            </span>
                            <button type="button" onClick={() => setAttachment(null)} className="rounded-full px-3 py-1.5 text-xs font-black text-slate-500 hover:bg-white hover:text-red-600">
                              {t("documentRemove")}
                            </button>
                          </div>
                        ) : (
                          <label
                            htmlFor="document"
                            onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
                            onDragLeave={() => setDragging(false)}
                            onDrop={onDrop}
                            className={cn(
                              "mt-3 flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-8 text-center transition-all",
                              dragging ? "scale-[1.01] border-[#22B8CF] bg-[#67D0E4]/15" : "border-[#264D73]/15 bg-[#F3F9FD]/70 hover:border-[#67D0E4] hover:bg-[#67D0E4]/10",
                            )}
                          >
                            <input
                              id="document"
                              type="file"
                              accept={ACCEPT}
                              className="sr-only"
                              onChange={(e: ChangeEvent<HTMLInputElement>) => { acceptFile(e.target.files?.[0]); e.target.value = ""; }}
                            />
                            <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white text-[#264D73] shadow-sm">
                              {readingFile ? <Loader2 className="h-5 w-5 animate-spin" aria-hidden /> : <CloudUpload className="h-6 w-6" aria-hidden />}
                            </span>
                            <span className="mt-3 text-sm font-black text-[#12314d]">{readingFile ? t("documentReading") : t("documentDrop")}</span>
                            <span className="mt-1 text-xs text-slate-500">{t("documentTypes")}</span>
                          </label>
                        )}
                      </div>

                      <Field label={t("notes")} htmlFor="notes">
                        <Textarea id="notes" rows={4} value={answers.notes} placeholder={t("notesPh")} onChange={(e) => update("notes", e.target.value)} className="rounded-2xl border-[#264D73]/15 bg-white text-base focus-visible:ring-[#22B8CF]" />
                      </Field>

                      <label htmlFor="consent" className="flex items-start gap-3 rounded-2xl border border-[#264D73]/10 bg-[#F3F9FD]/70 p-4 text-sm leading-relaxed text-slate-600">
                        <input
                          id="consent"
                          type="checkbox"
                          checked={consent}
                          onChange={(e) => { setConsent(e.target.checked); setError(""); }}
                          className="mt-1 h-4 w-4 shrink-0 accent-[#264D73]"
                        />
                        <span>
                          {t("consentA")}{" "}
                          <Link href="/privacy" target="_blank" className="font-bold text-[#264D73] underline">{t("privacy")}</Link>
                          {t("consentB")}{" "}
                          <Link href="/terms" target="_blank" className="font-bold text-[#264D73] underline">{t("terms")}</Link>.
                        </span>
                      </label>
                    </div>
                  ) : null}

                  {/* Error */}
                  <div aria-live="polite" className="min-h-0">
                    {error ? (
                      <p className="mt-6 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-700 motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-top-1">
                        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                        {error}
                      </p>
                    ) : null}
                  </div>

                  {/* Navigation */}
                  <div className="mt-8 flex items-center justify-between gap-3 border-t border-[#264D73]/8 pt-6">
                    <button
                      type="button"
                      onClick={goBack}
                      disabled={submitting}
                      className="inline-flex h-12 items-center gap-2 rounded-full px-4 text-sm font-black text-slate-500 transition-colors hover:bg-[#264D73]/5 hover:text-[#264D73] disabled:opacity-50"
                    >
                      <ArrowLeft className="h-4 w-4" aria-hidden /> {t("back")}
                    </button>
                    <div className="flex items-center gap-4">
                      {screen !== "final" ? (
                        <span className="hidden items-center gap-1.5 text-xs font-semibold text-slate-400 sm:inline-flex">
                          <CornerDownLeft className="h-3.5 w-3.5" aria-hidden /> {t("pressEnter")}
                        </span>
                      ) : null}
                      <button
                        type="submit"
                        disabled={submitting || readingFile}
                        className="group inline-flex h-12 items-center gap-2 rounded-full bg-[#264D73] px-6 text-sm font-black text-white shadow-[0_18px_36px_-18px_rgba(38,77,115,0.9)] transition-all hover:-translate-y-0.5 hover:bg-[#1d3d5c] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#67D0E4]/50 disabled:translate-y-0 disabled:opacity-60"
                      >
                        {screen === "final" ? (
                          <>
                            {submitting ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Sparkles className="h-4 w-4 text-[#67D0E4]" aria-hidden />}
                            {submitting ? t("submitting") : t("submit")}
                          </>
                        ) : (
                          <>
                            {t("next")}
                            <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" aria-hidden />
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                </form>
              </Panel>
              <p className="mt-4 flex items-center justify-center gap-2 text-xs font-semibold text-slate-500">
                <ShieldCheck className="h-3.5 w-3.5 text-[#22B8CF]" aria-hidden />
                {t("savedLocally")}
              </p>
            </div>

            {/* Recap rail */}
            <aside className="sticky top-6 hidden lg:block" aria-label={t("yourRequest")}>
              <div className="rounded-[1.75rem] border border-white/70 bg-white/65 p-5 shadow-[0_24px_60px_-40px_rgba(18,49,77,0.6)] backdrop-blur-xl">
                <p className="text-xs font-black uppercase tracking-[0.2em] text-[#1A7F9C]">{t("yourRequest")}</p>
                <ol className="relative mt-5 space-y-1">
                  <span className="absolute bottom-4 left-[19px] top-4 w-px bg-[#264D73]/10" aria-hidden />
                  {recap.map((item, index) => {
                    const current = item.step === screen;
                    const reachable = index <= furthest && !current && !submitting;
                    const done = !current && Boolean(item.value) && index <= furthest;
                    const Icon = item.icon;
                    return (
                      <li key={item.step}>
                        <button
                          type="button"
                          disabled={!reachable}
                          onClick={() => go(item.step, index < stepIndex ? -1 : 1)}
                          className={cn(
                            "group relative flex w-full items-start gap-3 rounded-xl p-1.5 text-left transition-colors",
                            reachable ? "hover:bg-white/80" : "cursor-default",
                          )}
                        >
                          <span
                            className={cn(
                              "relative z-10 flex h-7 w-7 shrink-0 items-center justify-center rounded-full border-2 transition-all",
                              current ? "border-[#22B8CF] bg-white text-[#1A7F9C] shadow-[0_0_0_4px_rgba(103,208,228,0.25)]"
                                : done ? "border-[#264D73] bg-[#264D73] text-white"
                                  : "border-[#264D73]/15 bg-white text-[#264D73]/40",
                            )}
                          >
                            {done ? <Check className="h-3.5 w-3.5" strokeWidth={3} aria-hidden /> : <Icon className="h-3.5 w-3.5" aria-hidden />}
                          </span>
                          <span className="min-w-0 flex-1 pt-0.5">
                            <span className={cn("block text-xs font-black", current ? "text-[#0B1F33]" : "text-[#12314d]/70")}>{t(item.label)}</span>
                            <span className={cn("block truncate text-xs", item.value ? "text-slate-600" : "text-slate-400")}>
                              {item.value || (current ? "…" : t("notAnswered"))}
                            </span>
                          </span>
                          {reachable ? (
                            <span className="mt-0.5 text-[10px] font-black uppercase tracking-wider text-[#1A7F9C] opacity-0 transition-opacity group-hover:opacity-100">{t("edit")}</span>
                          ) : null}
                        </button>
                      </li>
                    );
                  })}
                </ol>
              </div>
            </aside>
          </div>
        ) : null}

        {/* ================= Thank you ================= */}
        {screen === "done" ? (
          <div key="done" className={cn("mx-auto max-w-3xl", enter)}>
            <Panel>
              <div className="flex flex-col items-center text-center">
                <span className="relative flex h-20 w-20 items-center justify-center">
                  <span className="absolute inset-0 rounded-full bg-[#67D0E4]/30 motion-safe:animate-ping" style={{ animationIterationCount: 2 }} aria-hidden />
                  <span className="relative flex h-20 w-20 items-center justify-center rounded-full bg-gradient-to-br from-[#264D73] to-[#1A7F9C] text-white shadow-[0_20px_40px_-16px_rgba(38,77,115,0.9)] motion-safe:animate-in motion-safe:zoom-in-50 motion-safe:duration-500">
                    <Check className="h-9 w-9" strokeWidth={3} aria-hidden />
                  </span>
                </span>
                <h1 ref={headingRef} tabIndex={-1} className="mt-8 max-w-2xl font-display text-4xl font-normal leading-tight tracking-[-0.01em] outline-none sm:text-5xl">
                  {fill(t("thanksTitle"), { name: answers.fullName.trim() })}
                </h1>
                <p className="mt-5 max-w-xl text-base leading-7 text-slate-600">
                  {fill(t("thanksBody"), { school: answers.schoolName.trim(), email: answers.email.trim() })}
                </p>
              </div>

              <div className="mt-10 grid gap-6 md:grid-cols-2">
                <div className="rounded-2xl border border-[#264D73]/10 bg-[#F3F9FD]/70 p-5">
                  <p className="text-xs font-black uppercase tracking-[0.2em] text-[#1A7F9C]">{t("thanksNext")}</p>
                  <ol className="mt-4 space-y-4">
                    {(["thanksStep1", "thanksStep2", "thanksStep3"] as CopyKey[]).map((key, index) => (
                      <li key={key} className="flex items-center gap-3 text-sm font-semibold text-[#12314d]">
                        <span className={cn("flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-black", index === 0 ? "bg-[#22B8CF] text-white" : "border border-[#264D73]/15 bg-white text-[#264D73]")}>
                          {index + 1}
                        </span>
                        {t(key)}
                      </li>
                    ))}
                  </ol>
                </div>
                <div className="rounded-2xl border border-[#264D73]/10 bg-white p-5">
                  <p className="text-xs font-black uppercase tracking-[0.2em] text-[#1A7F9C]">{t("summary")}</p>
                  <dl className="mt-4 space-y-3 text-sm">
                    {([
                      ["sumLevel", labelOf(LEVEL_OPTIONS, answers.level)],
                      [detailLabel === "stepInstitution" ? "stepInstitution" : "sumSections", sectionsText],
                      ["sumBilingual", answers.subsystem === "bilingual" ? t("yes") : `${t("no")} · ${labelOf(LANGUAGE_OPTIONS, answers.subsystem).replace(/^(No|Non),\s*/, "")}`],
                      ["sumLocation", [answers.subDivision, locationText].filter(Boolean).join(", ")],
                      ["sumDocument", attachment?.name || t("none")],
                    ] as [CopyKey, string][]).map(([key, value]) => (
                      <div key={key} className="flex items-start justify-between gap-4">
                        <dt className="shrink-0 font-semibold text-slate-500">{t(key)}</dt>
                        <dd className="min-w-0 break-words text-right font-black text-[#0B1F33]">{value || "—"}</dd>
                      </div>
                    ))}
                  </dl>
                </div>
              </div>

              <div className="mt-10 flex flex-col-reverse items-center justify-center gap-3 sm:flex-row">
                <Link href="/contact" className="inline-flex h-12 items-center gap-2 rounded-full border border-[#264D73]/15 bg-white px-6 text-sm font-black text-[#264D73] transition-colors hover:bg-[#F3F9FD]">
                  <MessageCircle className="h-4 w-4" aria-hidden /> {t("contactUs")}
                </Link>
                <Link href="/" className="inline-flex h-12 items-center gap-2 rounded-full bg-[#264D73] px-6 text-sm font-black text-white shadow-[0_18px_36px_-18px_rgba(38,77,115,0.9)] transition-colors hover:bg-[#1d3d5c]">
                  {t("backHome")} <ArrowRight className="h-4 w-4" aria-hidden />
                </Link>
              </div>
            </Panel>
          </div>
        ) : null}
      </section>
    </main>
  );
}

/* ------------------------------------------------------------------------ */
/* Pieces                                                                    */
/* ------------------------------------------------------------------------ */

const inputClass =
  "h-12 rounded-xl border-[#264D73]/15 bg-white text-base shadow-[0_1px_2px_rgba(18,49,77,0.04)] focus-visible:ring-[#22B8CF] focus:ring-[#22B8CF] data-[placeholder]:text-slate-400";

/** The same layered wash as the landing hero, so this page feels like part of the site. */
function Backdrop() {
  const mask = "radial-gradient(ellipse 80% 70% at 50% 30%, #000 40%, transparent 100%)";
  return (
    <>
      <div className="absolute inset-0 -z-30" style={{ background: "linear-gradient(180deg, #E8F2FA 0%, #F3F9FD 48%, #FBFCFE 100%)" }} aria-hidden />
      <div className="pointer-events-none absolute inset-0 -z-20 overflow-hidden" aria-hidden>
        <div className="absolute -left-48 -top-56 h-[38rem] w-[38rem] rounded-full bg-[#67D0E4]/30 blur-[110px]" />
        <div className="absolute -right-40 -top-24 h-[32rem] w-[32rem] rounded-full bg-[#264D73]/14 blur-[110px]" />
        <div className="absolute bottom-[-14rem] left-1/3 h-[30rem] w-[30rem] rounded-full bg-[#8FD9E8]/20 blur-[110px]" />
      </div>
      <div
        className="pointer-events-none absolute inset-0 -z-20"
        aria-hidden
        style={{
          backgroundImage: "linear-gradient(#264D73 1px, transparent 1px), linear-gradient(90deg, #264D73 1px, transparent 1px)",
          backgroundSize: "56px 56px",
          opacity: 0.05,
          WebkitMaskImage: mask,
          maskImage: mask,
        }}
      />
    </>
  );
}

function Panel({ children }: { children: ReactNode }) {
  return (
    <div className="rounded-[2rem] border border-white/80 bg-white/85 p-6 shadow-[0_1px_2px_rgba(18,49,77,0.04),0_40px_80px_-48px_rgba(18,49,77,0.55)] backdrop-blur-xl sm:p-10">
      {children}
    </div>
  );
}

function StepHeading({
  headingRef,
  eyebrow,
  title,
  lead,
}: {
  headingRef: Ref<HTMLHeadingElement>;
  eyebrow: string;
  title: string;
  lead?: string;
}) {
  return (
    <div className="mt-8">
      <p className="text-sm font-black text-[#264D73]/60">{eyebrow}</p>
      <h1 id="step-title" ref={headingRef} tabIndex={-1} className="mt-2 font-display text-[2.2rem] font-normal leading-[1.08] tracking-[-0.01em] text-[#0B1F33] outline-none sm:text-5xl">
        {title}
      </h1>
      {lead ? <p className="mt-3 max-w-2xl text-base leading-7 text-slate-600">{lead}</p> : null}
    </div>
  );
}

function Field({
  label,
  htmlFor,
  hint,
  className,
  children,
}: {
  label: string;
  htmlFor: string;
  hint?: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={cn("space-y-2", className)}>
      <label htmlFor={htmlFor} className="block text-sm font-black text-[#12314d]">{label}</label>
      {children}
      {hint ? <p className="text-xs text-slate-500">{hint}</p> : null}
    </div>
  );
}

function OptionCard({
  option,
  title,
  note,
  hint,
  multi,
  tile,
  selected,
  onPick,
  delay,
}: {
  option: Option;
  title: string;
  note?: string;
  hint: string;
  multi: boolean;
  tile: boolean;
  selected: boolean;
  onPick: () => void;
  delay: number;
}) {
  const Icon = option.icon;
  const badge = (
    <span
      className={cn(
        "flex h-7 w-7 shrink-0 items-center justify-center rounded-full border text-[11px] font-black transition-all duration-300",
        selected ? "scale-110 border-transparent bg-[#22B8CF] text-white" : "border-[#264D73]/15 bg-white text-[#264D73]/50",
      )}
      aria-hidden
    >
      {selected ? <Check className="h-4 w-4" strokeWidth={3} /> : hint}
    </span>
  );
  const iconBox = (
    <span
      className={cn(
        "flex shrink-0 items-center justify-center rounded-2xl transition-colors duration-300",
        tile ? "h-12 w-12 sm:h-14 sm:w-14" : "h-12 w-12",
        selected ? "bg-[#264D73] text-white" : "bg-[#E8F2FA] text-[#264D73] group-hover:bg-[#67D0E4]/25",
      )}
      aria-hidden
    >
      {Icon ? <Icon className={tile ? "h-6 w-6 sm:h-7 sm:w-7" : "h-6 w-6"} /> : <span className="text-sm font-black tracking-wider">{option.glyph}</span>}
    </span>
  );
  return (
    <button
      type="button"
      role={multi ? "checkbox" : "radio"}
      aria-checked={selected}
      onClick={onPick}
      style={{ animationDelay: `${delay}ms` }}
      className={cn(
        "group relative w-full rounded-2xl border p-4 text-left transition-all duration-300 sm:p-5",
        "motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-2 motion-safe:fill-mode-backwards motion-safe:duration-500",
        "hover:-translate-y-0.5 hover:border-[#67D0E4] hover:shadow-[0_18px_40px_-24px_rgba(18,49,77,0.45)]",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#22B8CF] focus-visible:ring-offset-2",
        selected
          ? "border-[#22B8CF] bg-gradient-to-br from-[#67D0E4]/15 via-white to-white shadow-[0_18px_40px_-24px_rgba(34,184,207,0.75)]"
          : "border-[#264D73]/10 bg-white/90",
        tile ? "flex flex-col sm:min-h-[11rem] sm:gap-4" : "flex items-center gap-4",
      )}
    >
      {tile ? (
        <>
          {/* A row on phones, a tall tile from the sm breakpoint up. */}
          <div className="flex items-center gap-4 sm:items-start sm:justify-between">
            {iconBox}
            <span className="min-w-0 flex-1 sm:hidden">
              <span className="block text-base font-black text-[#0B1F33]">{title}</span>
              {note ? <span className="mt-0.5 block text-sm text-slate-500">{note}</span> : null}
            </span>
            {badge}
          </div>
          <span className="mt-auto hidden sm:block">
            <span className="block text-lg font-black text-[#0B1F33]">{title}</span>
            {note ? <span className="mt-1 block text-sm leading-5 text-slate-500">{note}</span> : null}
          </span>
        </>
      ) : (
        <>
          {iconBox}
          <span className="min-w-0 flex-1">
            <span className="block text-base font-black text-[#0B1F33]">{title}</span>
            {note ? <span className="mt-0.5 block text-sm text-slate-500">{note}</span> : null}
          </span>
          {badge}
        </>
      )}
    </button>
  );
}
