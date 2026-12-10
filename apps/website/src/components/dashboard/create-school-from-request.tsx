"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertCircle, Building2, CheckCircle2, Copy, Loader2, Mail } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { ordersService } from "@/lib/api/services/orders.service";
import type { CreateSchoolFromOrderChanges, Order, SchoolDraft, SchoolFromOrder } from "@/lib/api/types";

/**
 * The founders' "Create school account" button on a school account request.
 *
 * One click turns what the school typed into the "Host your school" flow into
 * the school and its administrator account: nothing is typed a second time.
 * The founder sees what will be created and may correct the school's name,
 * short code, head, email and phone first. The school then gets its welcome
 * email (administrator matricule and activation guide), the requester is told,
 * and the request is marked processed. A request that already has its school
 * shows that school instead of the button.
 */
export function CreateSchoolFromRequest({
  order,
  canCreate,
  queryKey = ["platform-orders"],
}: {
  order: Order;
  /** Executives with the Schools module. Others only see that a school was created. */
  canCreate: boolean;
  /** The orders list to refresh once the school exists. */
  queryKey?: unknown[];
}) {
  const [open, setOpen] = useState(false);

  return (
    <>
      {order.school_id ? (
        <div className="flex w-full items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-800 sm:w-auto">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          <p className="min-w-0">
            School account created: <strong>{order.school_created_name || order.school_id}</strong>
            {order.school_matricule && (
              <>
                {" "}· administrator matricule <strong className="break-all font-mono">{order.school_matricule}</strong>
              </>
            )}
            {" "}
            <Link href="/dashboard/schools" className="whitespace-nowrap font-bold underline underline-offset-2">
              Open schools
            </Link>
          </p>
        </div>
      ) : (
        canCreate && (
          <Button onClick={() => setOpen(true)} variant="secondary" className="gap-2 font-bold">
            <Building2 className="h-4 w-4" aria-hidden />
            Create school account
          </Button>
        )
      )}
      {/* Stays open on its success screen after the list refresh shows the request as done. */}
      {open && <CreateSchoolDialog order={order} queryKey={queryKey} onClose={() => setOpen(false)} />}
    </>
  );
}

const EDITABLE: { key: keyof CreateSchoolFromOrderChanges; label: string; hint?: string; type?: string }[] = [
  { key: "name", label: "School name" },
  { key: "short_name", label: "Short code", hint: "Becomes the school ID, e.g. GBHS-D" },
  { key: "principal", label: "Head of school" },
  { key: "email", label: "Administrator email", hint: "The welcome email and matricule go here", type: "email" },
  { key: "phone", label: "School phone", type: "tel" },
];

const LEVELS: Record<string, string> = { basic: "Basic (nursery / primary)", secondary: "Secondary", higher: "Higher education" };
const TYPES: Record<string, string> = { general: "General", technical: "Technical", mixed: "General + technical" };
const SUBSYSTEMS: Record<string, string> = { francophone: "Francophone", anglophone: "Anglophone", bilingual: "Bilingual" };

type ApiError = { response?: { status?: number; data?: any } };

function errorParts(err: unknown): { message: string; fields: Record<string, string> } {
  const data = (err as ApiError)?.response?.data ?? {};
  const raw = (data.errors && typeof data.errors === "object" ? data.errors : data) as Record<string, unknown>;
  const fields: Record<string, string> = {};
  for (const [key, value] of Object.entries(raw || {})) {
    if (["status", "message", "code", "detail", "errors"].includes(key)) continue;
    const text = Array.isArray(value) ? value.map(String).join(" ") : typeof value === "string" ? value : "";
    if (text) fields[key === "id" ? "short_name" : key] = text;
  }
  const first = Object.values(fields)[0];
  const message =
    (typeof data.detail === "string" && data.detail) ||
    (data.message && data.message !== "Validation error." ? String(data.message) : "") ||
    first ||
    "The school could not be created. Try again.";
  return { message, fields };
}

function CreateSchoolDialog({ order, queryKey, onClose }: { order: Order; queryKey: unknown[]; onClose: () => void }) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [values, setValues] = useState<CreateSchoolFromOrderChanges | null>(null);
  const [created, setCreated] = useState<SchoolFromOrder | null>(null);
  const [existing, setExisting] = useState<SchoolFromOrder | null>(null);
  const [problem, setProblem] = useState<{ message: string; fields: Record<string, string> } | null>(null);

  const draftQuery = useQuery({
    queryKey: ["order-school-draft", order.id],
    queryFn: () => ordersService.getSchoolDraft(String(order.id)),
    staleTime: 0,
    gcTime: 0,
  });
  const response = draftQuery.data;
  const draft: SchoolDraft | null = response && !response.already_created ? response.draft ?? null : null;

  useEffect(() => {
    if (!response) return;
    if (response.already_created && response.school) {
      setExisting(response.school);
      void queryClient.invalidateQueries({ queryKey });
    } else if (!values && response.draft) {
      const d = response.draft;
      setValues({ name: d.name, short_name: d.short_name, principal: d.principal, email: d.email, phone: d.phone });
    }
  }, [response, values, queryClient, queryKey]);

  const create = useMutation({
    mutationFn: () => ordersService.createSchoolFromOrder(String(order.id), values ?? {}),
    onSuccess: (result) => {
      setCreated(result.school);
      setProblem(null);
      void queryClient.invalidateQueries({ queryKey });
      toast({ title: "School account created", description: result.detail });
    },
    onError: (err) => {
      const status = (err as ApiError)?.response?.status;
      const data = (err as ApiError)?.response?.data;
      if (status === 409 && data?.school) {
        setExisting(data.school as SchoolFromOrder);
        void queryClient.invalidateQueries({ queryKey });
        return;
      }
      setProblem(errorParts(err));
    },
  });

  const set = (key: keyof CreateSchoolFromOrderChanges, value: string) => {
    setValues((prev) => ({ ...(prev ?? {}), [key]: value }));
    // Editing a field clears its error; once no field error is left, the whole problem goes.
    setProblem((prev) => {
      if (!prev?.fields[key]) return prev;
      const { [key]: _cleared, ...fields } = prev.fields;
      return Object.keys(fields).length ? { ...prev, fields } : null;
    });
  };

  const missing = values ? EDITABLE.filter(({ key }) => !String(values[key] ?? "").trim()).map(({ label }) => label) : [];
  const done = created ?? existing;
  // Errors shown under a field stay there; anything else (no field, or a field not in this dialog) shows in one box.
  const otherErrors = problem
    ? Object.entries(problem.fields)
        .filter(([key]) => !EDITABLE.some((field) => field.key === key))
        .map(([key, text]) => `${key.replace(/_/g, " ")}: ${text}`)
    : [];
  const generalError = problem ? (Object.keys(problem.fields).length === 0 ? problem.message : otherErrors.join(" ")) : "";

  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast({ title: "Copied", description: text });
    } catch {
      /* the matricule stays on screen */
    }
  };

  return (
    <Dialog open onOpenChange={(next) => !next && !create.isPending && onClose()}>
      <DialogContent className="max-h-[90vh] max-w-xl overflow-y-auto">
        {done ? (
          <>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 text-primary">
                <CheckCircle2 className="h-5 w-5 text-emerald-600" aria-hidden />
                {created ? `${done.name} is on EduIgnite` : "This request already has its school"}
              </DialogTitle>
              <DialogDescription>
                {created
                  ? "The school and its administrator account were created from the request. The request is marked processed."
                  : "A school account was already created from this request, so nothing new was created."}
              </DialogDescription>
            </DialogHeader>
            <dl className="grid grid-cols-[auto,1fr] gap-x-4 gap-y-2 rounded-2xl bg-primary/5 p-4 text-sm">
              <dt className="text-muted-foreground">School</dt>
              <dd className="font-bold text-primary">{done.name}</dd>
              <dt className="text-muted-foreground">School ID</dt>
              <dd className="font-mono">{done.id}</dd>
              <dt className="text-muted-foreground">Administrator matricule</dt>
              <dd className="flex items-center gap-2">
                <span className="font-mono font-bold text-primary">{done.matricule}</span>
                <Button type="button" size="sm" variant="ghost" className="h-7 gap-1 px-2" onClick={() => copy(done.matricule)}>
                  <Copy className="h-3.5 w-3.5" aria-hidden /> Copy
                </Button>
              </dd>
              <dt className="text-muted-foreground">Status</dt>
              <dd>{done.status}</dd>
            </dl>
            {created && (
              <p className="flex items-start gap-2 text-sm text-muted-foreground">
                <Mail className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden />
                <span>
                  The welcome email, with this matricule and the activation guide, is on its way to{" "}
                  <strong className="text-primary">{done.email}</strong>. The administrator signs in with “Activate account”
                  and chooses their own password.
                </span>
              </p>
            )}
            <DialogFooter className="gap-2 sm:gap-0">
              <Button variant="outline" asChild>
                <Link href="/dashboard/schools">Open schools</Link>
              </Button>
              <Button onClick={onClose}>Done</Button>
            </DialogFooter>
          </>
        ) : (
          <>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 text-primary">
                <Building2 className="h-5 w-5" aria-hidden /> Create school account
              </DialogTitle>
              <DialogDescription>
                Everything below comes from the request of {order.full_name || order.fullName}. Check it, correct anything
                that needs it, and create the school and its administrator account in one step.
              </DialogDescription>
            </DialogHeader>

            {draftQuery.isLoading && (
              <div className="flex items-center gap-2 py-8 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Reading the request…
              </div>
            )}
            {draftQuery.isError && (
              <div className="flex items-start gap-2 rounded-xl bg-destructive/10 p-3 text-sm text-destructive">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                <span>{errorParts(draftQuery.error).message}</span>
              </div>
            )}

            {draft && values && (
              <form
                className="space-y-4"
                onSubmit={(event) => {
                  event.preventDefault();
                  if (!missing.length && !create.isPending) create.mutate();
                }}
              >
                <div className="grid gap-3 sm:grid-cols-2">
                  {EDITABLE.map(({ key, label, hint, type }) => (
                    <div key={key} className={key === "name" ? "space-y-1 sm:col-span-2" : "space-y-1"}>
                      <Label htmlFor={`new-school-${key}`} className="text-xs font-bold">
                        {label}
                      </Label>
                      <Input
                        id={`new-school-${key}`}
                        type={type ?? "text"}
                        value={String(values[key] ?? "")}
                        onChange={(event) => set(key, event.target.value)}
                        aria-invalid={Boolean(problem?.fields[key])}
                        className={problem?.fields[key] ? "border-destructive" : undefined}
                      />
                      {problem?.fields[key] ? (
                        <p className="text-xs text-destructive">{problem.fields[key]}</p>
                      ) : (
                        hint && <p className="text-[11px] text-muted-foreground">{hint}</p>
                      )}
                    </div>
                  ))}
                </div>

                <dl className="grid grid-cols-[auto,1fr] gap-x-4 gap-y-1.5 rounded-2xl bg-primary/5 p-4 text-xs">
                  <dt className="text-muted-foreground">Level</dt>
                  <dd className="font-semibold text-primary">
                    {LEVELS[draft.education_category] ?? draft.education_category}
                    {draft.basic_section ? ` · ${draft.basic_section === "nursery" ? "Nursery" : "Primary"} only` : ""}
                    {draft.education_category === "secondary" ? ` · ${TYPES[draft.school_type] ?? draft.school_type}` : ""}
                  </dd>
                  <dt className="text-muted-foreground">Subsystem</dt>
                  <dd className="font-semibold text-primary">{SUBSYSTEMS[draft.subsystem] ?? draft.subsystem}</dd>
                  <dt className="text-muted-foreground">Location</dt>
                  <dd className="font-semibold text-primary">
                    {[draft.city_village, draft.sub_division, draft.division, draft.region].filter(Boolean).join(", ") || draft.location}
                  </dd>
                  {draft.address && (
                    <>
                      <dt className="text-muted-foreground">Address</dt>
                      <dd className="font-semibold text-primary">{draft.address}</dd>
                    </>
                  )}
                  {draft.founded_year ? (
                    <>
                      <dt className="text-muted-foreground">Founded</dt>
                      <dd className="font-semibold text-primary">{draft.founded_year}</dd>
                    </>
                  ) : null}
                </dl>

                <p className="text-xs leading-relaxed text-muted-foreground">
                  The school is created as Pending, like with “Add school”. Its administrator gets a matricule and sets their
                  own password on first sign-in. The welcome email goes to the administrator email, the requester is told, and
                  this request is marked processed.
                </p>

                {generalError && (
                  <div className="flex items-start gap-2 rounded-xl bg-destructive/10 p-3 text-sm text-destructive" role="alert">
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                    <span>{generalError}</span>
                  </div>
                )}
                {missing.length > 0 && <p className="text-xs text-destructive">Fill in: {missing.join(", ")}.</p>}

                <DialogFooter className="gap-2 sm:gap-0">
                  <Button type="button" variant="outline" onClick={onClose} disabled={create.isPending}>
                    Cancel
                  </Button>
                  <Button type="submit" disabled={create.isPending || missing.length > 0} className="gap-2 font-bold">
                    {create.isPending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Building2 className="h-4 w-4" aria-hidden />}
                    {create.isPending ? "Creating…" : "Create school account"}
                  </Button>
                </DialogFooter>
              </form>
            )}
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
