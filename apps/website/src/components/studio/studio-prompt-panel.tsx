"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle2, Lightbulb, Loader2, Send, Sparkles, Wand2 } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { getApiErrorMessage } from "@/lib/api/errors";
import { studioService, type StudioBriefPlan, type StudioFormat, type StudioLanguage } from "@/lib/api/services/studio.service";
import { Button } from "@/components/ui/button";
import { useTr } from "@/components/school-website/shared";

type LangChoice = "auto" | StudioLanguage | "both";

/**
 * Describe the video in your own words: what area, how long, which language and format. The Studio shows what it understood
 * (and what it cannot do) before anything is queued.
 */
export function StudioPromptPanel({ isFounder }: { isFounder: boolean }) {
  const tr = useTr();
  const ui: StudioLanguage = tr("en", "fr") === "fr" ? "fr" : "en";
  const { toast } = useToast();
  const qc = useQueryClient();
  const [prompt, setPrompt] = useState("");
  const [language, setLanguage] = useState<LangChoice>("auto");
  const [minutes, setMinutes] = useState("");
  const [runNow, setRunNow] = useState(false);
  const [plan, setPlan] = useState<StudioBriefPlan | null>(null);

  const samples = useQuery({ queryKey: ["studio", "brief-samples"], queryFn: () => studioService.briefSamples(), staleTime: Infinity });

  const body = () => ({
    prompt: prompt.trim(),
    language,
    ui_language: ui,
    ...(minutes ? { duration_minutes: Number(minutes) } : {}),
  });

  const preview = useMutation({
    mutationFn: () => studioService.briefPreview(body()),
    onSuccess: setPlan,
    onError: (e) => toast({ variant: "destructive", title: tr("Could not read the request", "Impossible de lire la demande"), description: getApiErrorMessage(e) }),
  });
  const create = useMutation({
    mutationFn: () => studioService.briefCreate({ ...body(), ...(isFounder && runNow ? { run_now: true } : {}) }),
    onSuccess: (r) => {
      toast({
        title: tr(`${r.jobs.length} video(s) requested`, `${r.jobs.length} video(s) demandee(s)`),
        description: isFounder && runNow ? tr("They will start within 10 minutes.", "Elles demarreront dans les 10 minutes.") : tr("They will be produced tonight.", "Elles seront produites cette nuit."),
      });
      setPlan(null);
      setPrompt("");
      qc.invalidateQueries({ queryKey: ["studio"] });
    },
    onError: (e) => toast({ variant: "destructive", title: tr("Could not queue the video", "Impossible de planifier la video"), description: getApiErrorMessage(e) }),
  });

  // One button: read the request and, when the Studio can record it, queue it straight away. When it cannot, show why.
  const send = useMutation({
    mutationFn: async () => {
      const understood = await studioService.briefPreview(body());
      if (!understood.can_run) return { plan: understood, queued: null };
      const queued = await studioService.briefCreate({ ...body(), ...(isFounder && runNow ? { run_now: true } : {}) });
      return { plan: understood, queued };
    },
    onSuccess: ({ plan: understood, queued }) => {
      if (!queued) {
        setPlan(understood);
        toast({ variant: "destructive", title: tr("This video cannot be recorded yet", "Cette video n'est pas encore enregistrable"), description: understood.warnings[0] ?? tr("Read the plan below and change the request.", "Lisez le plan ci-dessous et modifiez la demande.") });
        return;
      }
      toast({
        title: tr(`${queued.jobs.length} video(s) requested`, `${queued.jobs.length} video(s) demandee(s)`),
        description: isFounder && runNow ? tr("They will start within 10 minutes.", "Elles demarreront dans les 10 minutes.") : tr("They will be produced tonight.", "Elles seront produites cette nuit."),
      });
      setPlan(null);
      setPrompt("");
      qc.invalidateQueries({ queryKey: ["studio"] });
    },
    onError: (e) => toast({ variant: "destructive", title: tr("Could not send the request", "Impossible d'envoyer la demande"), description: getApiErrorMessage(e) }),
  });

  const list = samples.data?.samples[ui] ?? [];
  const tips = samples.data?.tips[ui] ?? [];
  const ready = prompt.trim().length >= 8;

  return (
    <section className="space-y-4 rounded-2xl border border-slate-200 bg-card p-5 shadow-sm dark:border-slate-800">
      <div className="flex items-center gap-2.5">
        <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary/10 text-primary"><Wand2 className="h-4 w-4" /></span>
        <h2 className="text-base font-bold">{tr("Describe the video you want", "Decrivez la video voulue")}</h2>
      </div>
      <p className="max-w-3xl text-sm text-muted-foreground">
        {tr("Say what the video should explain, for how long, in which language and where it will be posted. The Studio shows what it understood before it queues anything.",
          "Dites ce que la video doit expliquer, sa duree, sa langue et ou elle sera publiee. Le Studio montre ce qu'il a compris avant de planifier quoi que ce soit.")}
      </p>

      <textarea
        value={prompt}
        onChange={(e) => { setPrompt(e.target.value); setPlan(null); }}
        onKeyDown={(e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey) && ready && !send.isPending) { e.preventDefault(); send.mutate(); } }}
        rows={5}
        maxLength={2000}
        placeholder={list[0]?.prompt ?? ""}
        className="w-full resize-y rounded-xl border border-slate-200 bg-background p-3.5 text-sm leading-6 outline-none transition focus:border-primary/50 focus:ring-2 focus:ring-primary/20"
        aria-label={tr("Video request", "Demande de video")}
      />

      <div className="flex flex-wrap items-center gap-x-5 gap-y-3 text-xs font-semibold text-muted-foreground">
        <label className="flex items-center gap-2">
          {tr("Language", "Langue")}
          <select value={language} onChange={(e) => { setLanguage(e.target.value as LangChoice); setPlan(null); }} className="rounded-lg border border-slate-200 bg-background px-2 py-1.5 text-foreground">
            <option value="auto">{tr("Detect from my text", "Deduire de mon texte")}</option>
            <option value="en">English</option>
            <option value="fr">Francais</option>
            <option value="both">{tr("Both (two videos)", "Les deux (deux videos)")}</option>
          </select>
        </label>
        <label className="flex items-center gap-2">
          {tr("Length (minutes)", "Duree (minutes)")}
          <input type="number" min={0.5} max={20} step={0.5} value={minutes} onChange={(e) => { setMinutes(e.target.value); setPlan(null); }}
            placeholder={tr("from my text", "selon mon texte")} className="w-32 rounded-lg border border-slate-200 bg-background px-2 py-1.5 text-foreground" />
        </label>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <Button type="button" size="lg" disabled={!ready || send.isPending || create.isPending} onClick={() => send.mutate()}>
          {send.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Send className="mr-2 h-4 w-4" />}
          {tr("Send request", "Envoyer la demande")}
        </Button>
        <Button type="button" size="lg" variant="outline" disabled={!ready || preview.isPending} onClick={() => preview.mutate()}>
          {preview.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Sparkles className="mr-2 h-4 w-4" />}
          {tr("Preview the plan", "Voir le plan")}
        </Button>
        {isFounder && (
          <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold">
            <input type="checkbox" checked={runNow} onChange={(e) => setRunNow(e.target.checked)} />
            {tr("Run now instead of tonight", "Lancer maintenant au lieu de cette nuit")}
          </label>
        )}
        {!ready && <span className="text-xs text-muted-foreground">{tr("Write at least a short sentence (8 characters).", "Ecrivez au moins une courte phrase (8 caracteres).")}</span>}
      </div>

      {list.length > 0 && (
        <div className="space-y-2">
          <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-muted-foreground">
            <Lightbulb className="h-3.5 w-3.5" />{tr("Sample prompts (tap to use)", "Exemples de demandes (touchez pour utiliser)")}
          </p>
          <ul className="grid gap-2 md:grid-cols-2">
            {list.map((s) => (
              <li key={s.title}>
                <button type="button" onClick={() => { setPrompt(s.prompt); setPlan(null); }}
                  className="h-full w-full rounded-xl border border-slate-200 bg-muted/30 p-3 text-left text-sm transition hover:border-primary/40 hover:bg-muted/60">
                  <span className="block text-xs font-bold text-primary">{s.title}</span>
                  <span className="mt-1 line-clamp-3 block leading-6 text-muted-foreground">{s.prompt}</span>
                </button>
              </li>
            ))}
          </ul>
          <details className="rounded-xl border p-3 text-sm">
            <summary className="cursor-pointer font-semibold">{tr("How to write a good request", "Comment bien ecrire sa demande")}</summary>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-muted-foreground">{tips.map((t) => <li key={t}>{t}</li>)}</ul>
          </details>
        </div>
      )}


      {plan && (
        <div className="space-y-3 rounded-xl border border-primary/30 bg-primary/5 p-4 text-sm">
          <p className="flex items-center gap-2 font-bold"><CheckCircle2 className="h-4 w-4 text-primary" />{tr("My plan", "Mon plan")} - {plan.estimate_label}</p>
          <ul className="list-disc space-y-1 pl-5">{plan.understood.map((u) => <li key={u}>{u}</li>)}</ul>
          {plan.chapters.length > 0 && (
            <ol className="space-y-1 rounded-lg bg-background p-3">
              {plan.chapters.map((c, i) => (
                <li key={c.id}><span className="font-semibold">{i + 1}. {c.title}</span> <span className="text-muted-foreground">({c.seconds}s) {c.summary}</span></li>
              ))}
            </ol>
          )}
          {plan.warnings.map((w) => (
            <p key={w} className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 p-2 text-amber-900"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />{w}</p>
          ))}
          <p className="text-xs text-muted-foreground">{plan.run_time_note}</p>
          <Button type="button" disabled={!plan.can_run || create.isPending} onClick={() => create.mutate()}>
            {create.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            {plan.can_run
              ? tr(`Queue ${plan.jobs} video(s)`, `Planifier ${plan.jobs} video(s)`)
              : tr("Cannot be recorded yet", "Pas encore enregistrable")}
          </Button>
        </div>
      )}
    </section>
  );
}
