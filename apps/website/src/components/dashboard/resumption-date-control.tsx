"use client";

import { useEffect, useState } from "react";
import { CalendarClock, Check, Loader2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useI18n } from "@/lib/i18n-context";
import { getApiErrorMessage } from "@/lib/api/errors";
import { gradesService, type ReportCardPeriod } from "@/lib/api/services/grades.service";
import { formatResumptionDate } from "@/lib/resumption-date";

/**
 * Principal side of the report-card section: the date school resumes after the
 * chosen period. It is printed in large type at the bottom of every report card
 * of that period, so pupils and parents know when to come back.
 */
export function ResumptionDateControl({
  period,
  periodLabel,
}: {
  /** The sequence or term being printed; null while none is chosen. */
  period: ReportCardPeriod | null;
  /** How the period is named on screen, e.g. "Term 1 - 2026-2027". */
  periodLabel: string;
}) {
  const { language } = useI18n();
  const en = language !== "fr";
  const periodKey = period ? JSON.stringify(period) : "";
  const [saved, setSaved] = useState("");
  const [draft, setDraft] = useState("");
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [justSaved, setJustSaved] = useState(false);

  useEffect(() => {
    setSaved("");
    setDraft("");
    setError("");
    setJustSaved(false);
    if (!period) return;
    let alive = true;
    setLoading(true);
    gradesService
      .getReportCardResumption(period)
      .then((value) => {
        if (!alive) return;
        setSaved(value);
        setDraft(value);
      })
      .catch((e) => alive && setError(getApiErrorMessage(e)))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
    // periodKey stands for `period`, whose object identity changes every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [periodKey]);

  const save = async (value: string) => {
    if (!period) return;
    setBusy(true);
    setError("");
    setJustSaved(false);
    try {
      const stored = await gradesService.setReportCardResumption(period, value);
      setSaved(stored);
      setDraft(stored);
      setJustSaved(true);
    } catch (e) {
      setError(getApiErrorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const shown = formatResumptionDate(saved, en ? "en" : "fr");
  const changed = draft !== saved;

  return (
    <div className="rounded-2xl border-2 border-amber-300 bg-amber-50 p-4 sm:p-5">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-start gap-3">
          <span className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-500 text-white">
            <CalendarClock className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <p className="text-base font-black text-amber-950">{en ? "School resumes on" : "Reprise des cours"}</p>
            <p className="text-sm text-amber-900/80">
              {!period
                ? en
                  ? "Choose the report-card period first."
                  : "Choisissez d'abord la période du bulletin."
                : en
                  ? `Printed in large type at the bottom of every ${periodLabel} report card, so pupils and parents know when to come back.`
                  : `Imprimée en gros caractères en haut de chaque bulletin (${periodLabel}), pour que les élèves et les parents sachent quand revenir.`}
            </p>
            {loading ? (
              <p className="mt-1 text-sm text-amber-900/70">{en ? "Loading..." : "Chargement..."}</p>
            ) : shown ? (
              <p className="mt-1 text-sm font-bold text-amber-950">
                {justSaved ? <Check className="mr-1 inline h-4 w-4 text-emerald-600" /> : null}
                {en ? "On the cards:" : "Sur les bulletins :"} {shown}
              </p>
            ) : period ? (
              <p className="mt-1 text-sm font-semibold text-amber-900/70">
                {en ? "No date set yet: the cards show no resumption date." : "Aucune date : les bulletins n'affichent pas de reprise."}
              </p>
            ) : null}
            {error ? <p className="mt-1 text-sm font-semibold text-red-700">{error}</p> : null}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Input
            type="date"
            value={draft}
            onChange={(e) => {
              setDraft(e.target.value);
              setJustSaved(false);
            }}
            disabled={!period || loading || busy}
            aria-label={en ? "School resumption date" : "Date de reprise des cours"}
            className="h-11 w-[170px] rounded-xl border-amber-300 bg-white font-semibold"
          />
          <Button
            onClick={() => void save(draft)}
            disabled={!period || loading || busy || !changed || !draft}
            className="h-11 gap-2 rounded-xl bg-amber-600 font-bold text-white hover:bg-amber-700"
          >
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
            {en ? "Save date" : "Enregistrer"}
          </Button>
          {saved ? (
            <Button
              variant="ghost"
              onClick={() => void save("")}
              disabled={busy}
              className="h-11 gap-1 rounded-xl text-amber-900 hover:bg-amber-100"
              title={en ? "Remove the date from the cards" : "Retirer la date des bulletins"}
            >
              <X className="h-4 w-4" /> {en ? "Remove" : "Retirer"}
            </Button>
          ) : null}
        </div>
      </div>
    </div>
  );
}
