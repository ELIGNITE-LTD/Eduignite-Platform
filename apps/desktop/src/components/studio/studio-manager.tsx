"use client";

import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Clock3, Download, Library, Loader2, Moon, Play, Search, Settings2, Shrink, Trash2, Video, Wand2, XCircle } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/lib/auth-context";
import { getApiErrorMessage } from "@/lib/api/errors";
import {
  studioService, type StudioFormat, type StudioJob, type StudioLanguage, type StudioTopic,
} from "@/lib/api/services/studio.service";
import {
  deletesIn, formatDuration, formatSize, groupByLevel, isActive, jobTitle, statusLabel, windowLabel,
} from "@/lib/studio";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Switch } from "@/components/ui/switch";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useTr } from "@/components/school-website/shared";
import { StudioPromptPanel } from "./studio-prompt-panel";

const LEVEL_LABELS: Record<string, [string, string]> = {
  secondary: ["Secondary schools", "Etablissements secondaires"],
  primary: ["Primary schools", "Ecoles primaires"],
  nursery: ["Nursery schools", "Maternelles"],
  higher: ["Higher education", "Enseignement superieur"],
};

function LanguageSwitch({ value, onChange, label }: { value: StudioLanguage; onChange: (l: StudioLanguage) => void; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex rounded-xl border border-slate-200 bg-muted/60 p-1">
      {(["en", "fr"] as const).map((l) => (
        <button key={l} role="radio" aria-checked={value === l} onClick={() => onChange(l)}
          className={`rounded-lg px-3 py-1.5 text-xs font-bold uppercase ${value === l ? "bg-white text-primary shadow-sm" : "text-muted-foreground"}`}>
          {l}
        </button>
      ))}
    </div>
  );
}

function CompressControl({ job, format }: { job: StudioJob; format: StudioFormat }) {
  const tr = useTr();
  const { toast } = useToast();
  const qc = useQueryClient();
  const state = job.compression?.[format];
  const working = state?.state === "waiting" || state?.state === "running";
  const run = useMutation({
    mutationFn: () => studioService.compress(job.id, [format]),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["studio", "jobs"] }); },
    onError: (e) => toast({ variant: "destructive", title: tr("Could not compress", "Compression impossible"), description: getApiErrorMessage(e) }),
  });
  if (working) {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700">
        <Loader2 className="h-3.5 w-3.5 animate-spin" />
        {tr("Making it lighter...", "Allegement en cours...")}
      </span>
    );
  }
  if (state?.state === "done" && state.before && state.after) {
    const pct = Math.round(100 * (1 - state.after / state.before));
    return (
      <span className="text-xs font-semibold text-emerald-700">
        {tr(`Lighter: ${formatSize(state.before)} to ${formatSize(state.after)} (-${pct}%)`, `Allege : ${formatSize(state.before)} a ${formatSize(state.after)} (-${pct}%)`)}
      </span>
    );
  }
  if (state?.state === "skipped") {
    return <span className="text-xs text-muted-foreground">{tr("Already light", "Deja leger")}</span>;
  }
  return (
    <Button variant="outline" size="sm" className="gap-2" disabled={run.isPending} onClick={() => run.mutate()}
      title={state?.state === "failed" ? state.note : undefined}>
      {run.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Shrink className="h-4 w-4" />}
      {state?.state === "failed" ? tr("Try compressing again", "Reessayer de compresser") : tr("Compress", "Compresser")}
    </Button>
  );
}

/** On the job card itself (no need to open the player): lighten every video of this job at once, with the sizes shown. */
function JobCompress({ job }: { job: StudioJob }) {
  const tr = useTr();
  const { toast } = useToast();
  const qc = useQueryClient();
  const kinds = job.formats.filter((f) => job.files.includes(f));
  const states = kinds.map((k) => job.compression?.[k]);
  const working = states.some((c) => c?.state === "waiting" || c?.state === "running");
  const allSettled = kinds.length > 0 && states.every((c) => c && (c.state === "done" || c.state === "skipped"));
  const run = useMutation({
    mutationFn: () => studioService.compress(job.id, kinds),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["studio", "jobs"] }); toast({ title: tr("Making the videos lighter", "Allegement des videos"), description: tr("It runs in the background, one at a time.", "Cela se fait en arriere-plan, une video a la fois.") }); },
    onError: (e) => toast({ variant: "destructive", title: tr("Could not compress", "Compression impossible"), description: getApiErrorMessage(e) }),
  });
  const total = kinds.reduce((n, k) => n + (job.sizes[k] ?? 0), 0);
  if (!kinds.length) return null;
  if (working) {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700">
        <Loader2 className="h-3.5 w-3.5 animate-spin" />{tr("Making it lighter...", "Allegement en cours...")}
      </span>
    );
  }
  if (allSettled) {
    return <span className="text-xs font-semibold text-emerald-700">{tr("Light version ready", "Version legere prete")} · {formatSize(total)}</span>;
  }
  const failed = states.some((c) => c?.state === "failed");
  return (
    <Button size="sm" variant="outline" className="gap-2" disabled={run.isPending} onClick={() => run.mutate()}>
      {run.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Shrink className="h-4 w-4" />}
      {failed ? tr("Try compressing again", "Reessayer de compresser") : tr("Compress", "Compresser")}
      {total ? <span className="text-xs text-muted-foreground">{formatSize(total)}</span> : null}
    </Button>
  );
}

function Player({ job }: { job: StudioJob }) {
  const tr = useTr();
  const fr = tr("en", "fr") === "fr";
  const available = job.formats.filter((f) => job.files.includes(f));
  const [format, setFormat] = useState<StudioFormat>(available[0] ?? "laptop");
  const token = useQuery({
    queryKey: ["studio", "token", job.id],
    queryFn: () => studioService.mediaToken(job.id),
    staleTime: 60 * 60 * 1000,
  });
  if (token.isLoading) return <div className="flex h-40 items-center justify-center"><Loader2 className="h-5 w-5 animate-spin" /></div>;
  if (!token.data) return <p className="text-sm text-red-700">{tr("Could not open the video.", "Impossible d'ouvrir la video.")}</p>;
  const phone = format === "phone";
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        {available.length > 1 ? (
          <div role="tablist" className="inline-flex rounded-xl bg-muted p-1">
            {available.map((f) => (
              <button key={f} role="tab" aria-selected={format === f} onClick={() => setFormat(f)}
                className={`rounded-lg px-3 py-1.5 text-xs font-bold ${format === f ? "bg-white text-primary shadow-sm" : "text-muted-foreground"}`}>
                {f === "laptop" ? tr("Laptop", "Ordinateur") : tr("Phone", "Telephone")}
              </button>
            ))}
          </div>
        ) : <span />}
        <div className="flex flex-wrap gap-2">
          {available.map((f) => (
            <Button key={f} asChild variant="outline" size="sm" className="gap-2">
              <a href={studioService.downloadUrl(job.id, f, token.data)} download>
                <Download className="h-4 w-4" />
                {f === "laptop" ? tr("Laptop", "Ordinateur") : tr("Phone", "Telephone")}
                {job.sizes[f] ? <span className="text-xs text-muted-foreground">{formatSize(job.sizes[f])}</span> : null}
              </a>
            </Button>
          ))}
          <CompressControl job={job} format={format} />
          {job.files.includes("captions") && (
            <Button asChild variant="outline" size="sm" className="gap-2">
              <a href={studioService.downloadUrl(job.id, "captions", token.data)} download>
                <Download className="h-4 w-4" />{tr("Captions", "Sous-titres")}
              </a>
            </Button>
          )}
        </div>
      </div>
      <video
        key={`${job.id}-${format}`}
        controls
        preload="metadata"
        playsInline
        poster={job.files.includes("thumbnail") ? studioService.streamUrl(job.id, "thumbnail", token.data) : undefined}
        className={`mx-auto rounded-xl bg-black ${phone ? "max-h-[70vh] w-auto" : "w-full"}`}
      >
        <source src={studioService.streamUrl(job.id, format, token.data)} type="video/mp4" />
        {job.files.includes("captions") && (
          <track kind="subtitles" default srcLang={job.language} label={fr ? "Sous-titres" : "Captions"}
            src={studioService.streamUrl(job.id, "captions", token.data)} />
        )}
      </video>
    </div>
  );
}

function JobCard({ job, onDelete, onCancel, busy }: { job: StudioJob; onDelete: () => void; onCancel: () => void; busy: boolean }) {
  const tr = useTr();
  const fr = tr("en", "fr") === "fr";
  const [open, setOpen] = useState(false);
  const Icon = job.status === "ready" ? CheckCircle2 : job.status === "failed" || job.status === "cancelled" ? XCircle : job.status === "queued" ? Clock3 : Loader2;
  const tone = job.status === "ready" ? "bg-emerald-50 text-emerald-700 ring-emerald-200" : job.status === "failed" ? "bg-red-50 text-red-700 ring-red-200" : job.status === "cancelled" || job.status === "queued" ? "bg-slate-100 text-slate-600 ring-slate-200" : "bg-amber-50 text-amber-700 ring-amber-200";
  const running = ["studying", "recording", "editing"].includes(job.status);
  return (
    <li className="space-y-3 rounded-2xl border border-slate-200 bg-card p-4 shadow-sm dark:border-slate-800">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-semibold leading-snug">{jobTitle(job)}</p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {job.language.toUpperCase()} - {job.formats.map((f) => (f === "laptop" ? tr("Laptop", "Ordinateur") : tr("Phone", "Telephone"))).join(" + ")}
            {" - "}{job.source === "auto" ? tr("Daily video", "Video du jour") : tr(`Requested by ${job.requested_by_name || "a teammate"}`, `Demande par ${job.requested_by_name || "un membre"}`)}
            {job.duration_seconds ? ` - ${formatDuration(job.duration_seconds)}` : ""}
          </p>
        </div>
        <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ring-inset ${tone}`}>
          <Icon className={`h-4 w-4 ${running ? "animate-spin" : ""}`} />{statusLabel(job.status, fr)}
        </span>
      </div>

      {running && (
        <div className="space-y-1">
          <Progress value={job.progress} className="h-2" />
          <p className="text-xs text-muted-foreground">{job.progress}% {job.stage ? `- ${job.stage}` : ""}</p>
        </div>
      )}
      {job.status === "queued" && (
        <p className="text-xs text-muted-foreground">{tr("Waiting for the night window. It will start by itself.", "En attente de la fenetre de nuit. Elle demarrera toute seule.")}</p>
      )}
      {job.status === "failed" && job.error && <p role="alert" className="rounded-lg bg-red-50 p-2 text-xs text-red-800">{job.error}</p>}

      <div className="flex flex-wrap items-center gap-2">
        {job.status === "ready" && (
          <Button size="sm" className="gap-2" onClick={() => setOpen((v) => !v)}>
            <Play className="h-4 w-4" />{open ? tr("Hide video", "Masquer la video") : tr("Watch", "Regarder")}
          </Button>
        )}
        {job.status === "ready" && <JobCompress job={job} />}
        {job.status === "queued" && (
          <Button size="sm" variant="outline" disabled={busy} onClick={onCancel}>{tr("Cancel", "Annuler")}</Button>
        )}
        {!running && (
          <Button size="sm" variant="ghost" disabled={busy} onClick={onDelete} className="gap-2 text-red-700 hover:text-red-800">
            <Trash2 className="h-4 w-4" />{tr("Delete", "Supprimer")}
          </Button>
        )}
        {job.days_left !== null && <span className="ml-auto text-xs text-muted-foreground">{deletesIn(job.days_left, fr)}</span>}
      </div>
      {open && job.status === "ready" && <Player job={job} />}
    </li>
  );
}

export function StudioManager() {
  const tr = useTr();
  const fr = tr("en", "fr") === "fr";
  const { toast } = useToast();
  const { user } = useAuth();
  const isFounder = (user as any)?.role === "CEO" || (user as any)?.role === "CTO";
  const [runNow, setRunNow] = useState(false);
  const qc = useQueryClient();
  const [lang, setLang] = useState<StudioLanguage | null>(null);
  const [formats, setFormats] = useState<StudioFormat[]>(["laptop", "phone"]);
  const [confirmDelete, setConfirmDelete] = useState<StudioJob | null>(null);
  const [tab, setTab] = useState<"create" | "videos" | "settings">("create");
  const [search, setSearch] = useState("");
  const [levelFilter, setLevelFilter] = useState("all");
  const [videoFilter, setVideoFilter] = useState<"all" | "ready" | "progress" | "issues">("all");

  const topics = useQuery({ queryKey: ["studio", "topics"], queryFn: () => studioService.topics() });
  const settings = useQuery({ queryKey: ["studio", "settings"], queryFn: () => studioService.settings() });
  const jobs = useQuery({
    queryKey: ["studio", "jobs"],
    queryFn: () => studioService.jobs(),
    refetchInterval: (q) => ((q.state.data?.results ?? []).some((j) => isActive(j.status) || Object.values(j.compression ?? {}).some((c) => c?.state === "waiting" || c?.state === "running")) ? 5000 : 30000),
  });

  const language: StudioLanguage = lang ?? settings.data?.default_language ?? "en";
  const refresh = () => qc.invalidateQueries({ queryKey: ["studio"] });
  const fail = (title: string) => (e: unknown) => toast({ variant: "destructive", title, description: getApiErrorMessage(e) });

  const request = useMutation({
    mutationFn: (topic: StudioTopic) => studioService.request({ topic: topic.slug, language, formats, ...(isFounder && runNow ? { run_now: true } : {}) }),
    onSuccess: () => {
      toast({ title: tr("Video requested", "Video demandee"), description: isFounder && runNow ? tr("It will start within 10 minutes.", "Elle demarrera dans les 10 minutes.") : tr("It will be produced tonight.", "Elle sera produite cette nuit.") });
      refresh();
    },
    onError: fail(tr("Could not request the video", "Impossible de demander la video")),
  });
  const cancel = useMutation({ mutationFn: (id: string) => studioService.cancel(id), onSuccess: refresh, onError: fail(tr("Could not cancel", "Impossible d'annuler")) });
  const remove = useMutation({
    mutationFn: (id: string) => studioService.remove(id),
    onSuccess: () => { setConfirmDelete(null); refresh(); },
    onError: (e) => { setConfirmDelete(null); fail(tr("Could not delete", "Impossible de supprimer"))(e); },
  });
  const save = useMutation({
    mutationFn: (patch: Parameters<typeof studioService.saveSettings>[0]) => studioService.saveSettings(patch),
    onSuccess: (data) => { qc.setQueryData(["studio", "settings"], data); },
    onError: fail(tr("Could not save", "Impossible d'enregistrer")),
  });

  useEffect(() => { if (formats.length === 0) setFormats(["laptop"]); }, [formats]);

  const toggleFormat = (f: StudioFormat) =>
    setFormats((cur) => (cur.includes(f) ? (cur.length > 1 ? cur.filter((x) => x !== f) : cur) : [...cur, f]));

  const allTopics = (topics.data ?? []).filter((t) => t.status === "ready");
  const q = search.trim().toLowerCase();
  const visibleTopics = allTopics.filter((t) =>
    (levelFilter === "all" || t.level === levelFilter) &&
    (!q || `${t.title_en} ${t.title_fr} ${t.outline ?? ""}`.toLowerCase().includes(q)));
  const groups = groupByLevel(visibleTopics);
  const levels = Array.from(new Set(allTopics.map((t) => t.level)));
  const win = jobs.data?.night_window;
  const list = jobs.data?.results ?? [];
  const nReady = list.filter((j) => j.status === "ready").length;
  const nActive = list.filter((j) => ["studying", "recording", "editing"].includes(j.status)).length;
  const nQueued = list.filter((j) => j.status === "queued").length;
  const shown = list.filter((j) => videoFilter === "all" || (videoFilter === "ready" ? j.status === "ready" : videoFilter === "progress" ? ["studying", "recording", "editing", "queued"].includes(j.status) : ["failed", "cancelled"].includes(j.status)));

  const tabs: { id: typeof tab; label: string; icon: typeof Wand2; count?: number }[] = [
    { id: "create", label: tr("Create", "Creer"), icon: Wand2 },
    { id: "videos", label: tr("Your videos", "Vos videos"), icon: Library, count: list.length },
    { id: "settings", label: tr("Settings", "Parametres"), icon: Settings2 },
  ];
  const card = "rounded-2xl border border-slate-200 bg-card shadow-sm dark:border-slate-800";

  return (
    <div className="mx-auto w-full max-w-5xl space-y-6 pb-16">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="flex items-center gap-2.5 text-2xl font-bold tracking-tight">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary text-primary-foreground"><Video className="h-5 w-5" /></span>
            Studio
          </h1>
          <p className="mt-1.5 max-w-xl text-sm text-muted-foreground">
            {tr("Tutorial videos for every school level, in English and French, for laptops and phones.",
              "Videos tutoriels pour chaque niveau scolaire, en anglais et en francais, pour ordinateur et telephone.")}
          </p>
        </div>
        <dl className="flex gap-2 text-center">
          {[
            [nReady, tr("Ready", "Pretes"), "text-emerald-700"],
            [nActive, tr("In progress", "En cours"), "text-amber-700"],
            [nQueued, tr("Waiting", "En attente"), "text-slate-700"],
          ].map(([n, l, c]) => (
            <div key={String(l)} className="min-w-[4.5rem] rounded-xl border border-slate-200 bg-card px-3 py-2 dark:border-slate-800">
              <dd className={`text-lg font-bold leading-none ${c}`}>{n as number}</dd>
              <dt className="mt-1 text-[11px] font-medium text-muted-foreground">{l as string}</dt>
            </div>
          ))}
        </dl>
      </header>

      <p className="flex items-start gap-2.5 rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm text-slate-700 dark:border-slate-800 dark:bg-slate-900/40 dark:text-slate-300">
        <Moon className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" />
        <span>
          {tr(`Videos are produced at night${win ? ` (${windowLabel(win.start_hour_utc, win.end_hour_utc)}, Cameroon time)` : ""}, one at a time. A video requested now is usually ready the next morning. Finished videos are deleted after 7 days, so download what you want to keep.`,
            `Les videos sont produites la nuit${win ? ` (${windowLabel(win.start_hour_utc, win.end_hour_utc)}, heure du Cameroun)` : ""}, une a la fois. Une video demandee maintenant est en general prete le lendemain matin. Les videos terminees sont supprimees apres 7 jours : telechargez ce que vous voulez garder.`)}
        </span>
      </p>

      <nav role="tablist" className="flex gap-1 border-b border-slate-200 dark:border-slate-800">
        {tabs.map((t) => (
          <button key={t.id} role="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)}
            className={`-mb-px flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-semibold transition ${tab === t.id ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground"}`}>
            <t.icon className="h-4 w-4" />{t.label}
            {t.count ? <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-bold text-muted-foreground">{t.count}</span> : null}
          </button>
        ))}
      </nav>

      {tab === "create" && (
        <div className="space-y-6">
          <StudioPromptPanel isFounder={isFounder} />

          <section className={`${card} space-y-4 p-5`}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold">{tr("Pick a ready-made tutorial", "Choisir un tutoriel pret")}</h2>
                <p className="text-xs text-muted-foreground">{tr(`${allTopics.length} tutorials, one for each activity of the platform.`, `${allTopics.length} tutoriels, un pour chaque activite de la plateforme.`)}</p>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <LanguageSwitch value={language} onChange={setLang} label={tr("Video language", "Langue de la video")} />
                <div className="inline-flex gap-1 text-xs font-semibold">
                  {(["laptop", "phone"] as const).map((f) => (
                    <label key={f} className={`flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1.5 ${formats.includes(f) ? "border-primary/40 bg-primary/5 text-primary" : "border-slate-200 text-muted-foreground"}`}>
                      <input type="checkbox" className="accent-[hsl(var(--primary))]" checked={formats.includes(f)} onChange={() => toggleFormat(f)} />
                      {f === "laptop" ? tr("Laptop", "Ordinateur") : tr("Phone", "Telephone")}
                    </label>
                  ))}
                </div>
              </div>
            </div>
            {isFounder && (
              <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm dark:border-slate-800 dark:bg-slate-900/40">
                <input type="checkbox" className="mt-1" checked={runNow} onChange={(e) => setRunNow(e.target.checked)} />
                <span>
                  <span className="font-semibold">{tr("Run now (daytime test)", "Lancer maintenant (test de jour)")}</span>
                  <span className="block text-xs text-muted-foreground">
                    {tr("Starts immediately and uses up to two processor cores for an hour or more. The site may be slightly slower meanwhile.",
                      "Demarre immediatement et utilise jusqu'a deux coeurs de processeur pendant une heure ou plus. Le site peut etre legerement plus lent.")}
                  </span>
                </span>
              </label>
            )}
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative min-w-[12rem] flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <input value={search} onChange={(e) => setSearch(e.target.value)} type="search"
                  placeholder={tr("Search tutorials...", "Rechercher un tutoriel...")}
                  aria-label={tr("Search tutorials", "Rechercher un tutoriel")}
                  className="w-full rounded-xl border border-slate-200 bg-background py-2 pl-9 pr-3 text-sm outline-none focus:ring-2 focus:ring-primary/30" />
              </div>
              <div className="flex flex-wrap gap-1.5">
                {["all", ...levels].map((l) => (
                  <button key={l} onClick={() => setLevelFilter(l)} aria-pressed={levelFilter === l}
                    className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition ${levelFilter === l ? "border-primary bg-primary text-primary-foreground" : "border-slate-200 text-muted-foreground hover:bg-muted"}`}>
                    {l === "all" ? tr("All", "Tous") : LEVEL_LABELS[l]?.[fr ? 1 : 0] ?? l}
                  </button>
                ))}
              </div>
            </div>
            {topics.isLoading && <Loader2 className="h-5 w-5 animate-spin" />}
            {!topics.isLoading && groups.length === 0 && (
              <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">{tr("No tutorial matches your search.", "Aucun tutoriel ne correspond a votre recherche.")}</p>
            )}
            <div className="max-h-[32rem] space-y-5 overflow-y-auto pr-1">
              {groups.map((g) => (
                <div key={g.level} className="space-y-2">
                  <h3 className="sticky top-0 z-10 bg-card py-1 text-xs font-bold uppercase tracking-wide text-muted-foreground">
                    {LEVEL_LABELS[g.level]?.[fr ? 1 : 0] ?? g.level} <span className="font-medium normal-case">({g.topics.length})</span>
                  </h3>
                  <ul className="grid gap-2 sm:grid-cols-2">
                    {g.topics.map((t) => (
                      <li key={t.id} className="flex items-start justify-between gap-3 rounded-xl border border-slate-200 p-3 transition hover:border-primary/40 hover:bg-muted/30 dark:border-slate-800">
                        <div className="min-w-0">
                          <p className="text-sm font-semibold leading-snug">{fr ? t.title_fr : t.title_en}</p>
                          {t.outline && <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">{t.outline}</p>}
                        </div>
                        <Button size="sm" variant="outline" disabled={request.isPending} onClick={() => request.mutate(t)}>
                          {tr("Request", "Demander")}
                        </Button>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {tab === "videos" && (
        <section className="space-y-4">
          <div className="flex flex-wrap gap-1.5">
            {([["all", tr("All", "Toutes")], ["ready", tr("Ready", "Pretes")], ["progress", tr("In progress", "En cours")], ["issues", tr("Failed", "Echouees")]] as const).map(([id, label]) => (
              <button key={id} onClick={() => setVideoFilter(id)} aria-pressed={videoFilter === id}
                className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition ${videoFilter === id ? "border-primary bg-primary text-primary-foreground" : "border-slate-200 text-muted-foreground hover:bg-muted"}`}>
                {label}
              </button>
            ))}
          </div>
          {jobs.isLoading && <Loader2 className="h-5 w-5 animate-spin" />}
          {jobs.data && shown.length === 0 && (
            <p className="rounded-2xl border border-dashed p-10 text-center text-sm text-muted-foreground">
              {list.length === 0 ? tr("No videos yet. Go to Create to request one.", "Aucune video pour le moment. Allez dans Creer pour en demander une.") : tr("No videos in this view.", "Aucune video dans cette vue.")}
            </p>
          )}
          <ul className="space-y-3">
            {shown.map((j) => (
              <JobCard key={j.id} job={j} busy={cancel.isPending || remove.isPending}
                onCancel={() => cancel.mutate(j.id)} onDelete={() => setConfirmDelete(j)} />
            ))}
          </ul>
        </section>
      )}

      {tab === "settings" && (
        <section className={`${card} divide-y divide-slate-200 dark:divide-slate-800`}>
          <div className="flex items-center justify-between gap-4 p-5">
            <div>
              <p className="text-sm font-semibold">{tr("Daily video", "Video quotidienne")}</p>
              <p className="text-xs text-muted-foreground">{tr("Produce one new tutorial every night by itself.", "Produire un nouveau tutoriel chaque nuit automatiquement.")}</p>
            </div>
            <Switch checked={settings.data?.daily_enabled ?? true} disabled={!settings.data || save.isPending}
              onCheckedChange={(v) => save.mutate({ daily_enabled: v })} aria-label={tr("Daily video", "Video quotidienne")} />
          </div>
          <div className="flex items-center justify-between gap-4 p-5">
            <div>
              <p className="text-sm font-semibold">{tr("Default language", "Langue par defaut")}</p>
              <p className="text-xs text-muted-foreground">{tr("Used for the daily video and pre-selected for requests.", "Utilisee pour la video quotidienne et pre-selectionnee pour les demandes.")}</p>
            </div>
            <LanguageSwitch value={settings.data?.default_language ?? "en"} label={tr("Default language", "Langue par defaut")}
              onChange={(l) => { setLang(null); save.mutate({ default_language: l }); }} />
          </div>
        </section>
      )}

      <AlertDialog open={!!confirmDelete} onOpenChange={(o) => !o && setConfirmDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{tr("Delete this video?", "Supprimer cette video ?")}</AlertDialogTitle>
            <AlertDialogDescription>
              {tr("The video files are removed for good. This cannot be undone.", "Les fichiers video sont supprimes definitivement. Cette action est irreversible.")}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{tr("Keep", "Garder")}</AlertDialogCancel>
            <AlertDialogAction onClick={() => confirmDelete && remove.mutate(confirmDelete.id)}>{tr("Delete", "Supprimer")}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
