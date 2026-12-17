"use client";

/**
 * Document Settings: the school administrator chooses, for each document the
 * school generates, a template and its colours. Choices are saved per school
 * and per document on the server (`/schools/document-settings/`) and are used
 * by the real generators (previews, downloads and prints).
 */

import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, FileText, Loader2, Palette, RotateCcw, Save, ShieldAlert } from "lucide-react";

import { useAuth } from "@/lib/auth-context";
import { documentSettingsService, type DocumentLibraryEntry } from "@/lib/api/services/document-settings.service";
import { getApiErrorMessage } from "@/lib/api/errors";
import {
  colorProblem,
  normalizeDocumentStyle,
  updateDocumentStyle,
  type ColorKey,
  type DocumentColors,
  type DocumentStyle,
} from "@/lib/document-styles";
import { buildDocumentPreview, type PreviewRender } from "@/lib/document-settings-preview";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";

type Draft = { template: string; colors: DocumentColors };

const sameDraft = (a: Draft, b: Draft) =>
  a.template === b.template && (Object.keys(a.colors) as ColorKey[]).every((k) => a.colors[k] === b.colors[k]);

export default function DocumentSettingsPage() {
  const { user } = useAuth();
  const isAdmin = user?.role === "SCHOOL_ADMIN";
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const library = useQuery({
    queryKey: ["document-settings", user?.school?.id],
    queryFn: () => documentSettingsService.getLibrary(),
    enabled: Boolean(isAdmin && user?.school?.id),
    retry: 1,
  });

  const documents = library.data?.documents ?? [];
  const [selectedKey, setSelectedKey] = useState<string>("");
  const selected = documents.find((d) => d.key === selectedKey) ?? documents[0];

  if (!isAdmin) {
    return (
      <Card className="mx-auto mt-10 max-w-xl">
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><ShieldAlert className="h-5 w-5" /> Document Settings</CardTitle>
          <CardDescription>Only the school administrator can change the design of the school's documents.</CardDescription>
        </CardHeader>
      </Card>
    );
  }

  return (
    <div className="space-y-6 pb-12">
      <div>
        <h1 className="text-2xl font-black tracking-tight text-primary md:text-3xl">Document Settings</h1>
        <p className="mt-1 max-w-3xl text-sm text-muted-foreground">
          Choose the template and colours of each document your school produces. Every choice is saved for your
          school only and applies to previews, downloads and prints. Red highlighting of failing marks always stays
          red, whatever the colours.
        </p>
      </div>

      {library.isLoading ? (
        <div className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Loading your documents…</div>
      ) : library.isError ? (
        <Card>
          <CardContent className="flex flex-wrap items-center justify-between gap-3 p-6 text-sm">
            <span>{getApiErrorMessage(library.error, "The document library could not be loaded.")}</span>
            <Button variant="outline" size="sm" onClick={() => library.refetch()}>Try again</Button>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-6 xl:grid-cols-12">
          <div className="space-y-2 xl:col-span-3">
            <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Document library</p>
            {documents.map((doc) => (
              <button
                key={doc.key}
                type="button"
                onClick={() => setSelectedKey(doc.key)}
                className={cn(
                  "w-full rounded-xl border bg-card p-3 text-left transition hover:border-primary/60",
                  selected?.key === doc.key && "border-primary ring-2 ring-primary/20",
                )}
              >
                <div className="flex items-start gap-3">
                  <FileText className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-bold leading-tight">{doc.name}</p>
                    <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">{doc.description}</p>
                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                      <Badge variant="secondary" className="text-[10px]">
                        {doc.templates.find((t) => t.key === doc.style.template)?.name ?? doc.style.template}
                      </Badge>
                      {doc.style.customized ? <Badge className="text-[10px]">Customised</Badge> : null}
                    </div>
                  </div>
                </div>
              </button>
            ))}
          </div>

          <div className="xl:col-span-9">
            {selected ? (
              <DocumentEditor
                key={`${selected.key}:${selected.updated_at ?? ""}`}
                entry={selected}
                level={library.data?.education_level ?? "secondary"}
                onSaved={(style) => {
                  updateDocumentStyle(style);
                  queryClient.invalidateQueries({ queryKey: ["document-settings"] });
                }}
                toast={toast}
              />
            ) : (
              <Card><CardContent className="p-6 text-sm text-muted-foreground">No documents are available for this school.</CardContent></Card>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function DocumentEditor({
  entry,
  level,
  onSaved,
  toast,
}: {
  entry: DocumentLibraryEntry;
  level: "basic" | "secondary" | "higher";
  onSaved: (style: DocumentStyle) => void;
  toast: ReturnType<typeof useToast>["toast"];
}) {
  const saved: Draft = useMemo(
    () => ({ template: entry.style.template, colors: { ...entry.style.colors } }),
    [entry.style],
  );
  const defaults: Draft = useMemo(
    () => ({ template: entry.default_template, colors: { ...entry.default_colors } }),
    [entry.default_template, entry.default_colors],
  );
  const [draft, setDraft] = useState<Draft>(saved);
  // Hex inputs keep what is being typed; the draft only takes valid values.
  const [hexText, setHexText] = useState<Record<string, string>>({ ...saved.colors });
  const [busy, setBusy] = useState<"save" | "reset" | null>(null);

  const colorKeys = Object.keys(entry.default_colors) as ColorKey[];
  const problems = Object.fromEntries(
    colorKeys.map((k) => [k, colorProblem(entry.key, k, draft.colors[k])]),
  ) as Record<ColorKey, string | null>;
  const hasProblem = colorKeys.some((k) => problems[k]);
  const dirty = !sameDraft(draft, saved);
  const isDefault = sameDraft(draft, defaults);

  const setColor = (key: ColorKey, value: string) => {
    setHexText((p) => ({ ...p, [key]: value }));
    if (/^#[0-9a-fA-F]{6}$/.test(value)) setDraft((d) => ({ ...d, colors: { ...d.colors, [key]: value.toLowerCase() } }));
  };

  const restoreDefaults = () => {
    setDraft(defaults);
    setHexText({ ...defaults.colors });
  };

  const save = async () => {
    setBusy("save");
    try {
      const style = isDefault
        ? await documentSettingsService.reset(entry.key)
        : await documentSettingsService.save(entry.key, { template: draft.template, colors: draft.colors });
      onSaved(normalizeDocumentStyle(entry.key, style));
      toast({ title: "Saved", description: `${entry.name} will now use these settings.` });
    } catch (err) {
      toast({ variant: "destructive", title: "Not saved", description: getApiErrorMessage(err, "The settings could not be saved.") });
    } finally {
      setBusy(null);
    }
  };

  const previewStyle: DocumentStyle = useMemo(
    () => ({
      document_type: entry.key,
      template: draft.template,
      template_version: entry.templates.find((t) => t.key === draft.template)?.version ?? 1,
      colors: draft.colors,
      customized: !sameDraft(draft, defaults),
    }),
    [draft, defaults, entry.key, entry.templates],
  );

  return (
    <div className="grid gap-6 2xl:grid-cols-5">
      <div className="space-y-6 2xl:col-span-2">
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-lg">{entry.name}</CardTitle>
            <CardDescription>{entry.description}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Templates</p>
            <div className="grid gap-2 sm:grid-cols-2">
              {entry.templates.map((t) => {
                const active = draft.template === t.key;
                return (
                  <button
                    key={t.key}
                    type="button"
                    onClick={() => setDraft((d) => ({ ...d, template: t.key }))}
                    className={cn(
                      "relative rounded-lg border p-3 text-left transition hover:border-primary/60",
                      active && "border-primary bg-primary/5 ring-2 ring-primary/20",
                    )}
                    aria-pressed={active}
                  >
                    {active ? <Check className="absolute right-2 top-2 h-4 w-4 text-primary" /> : null}
                    <TemplateThumb template={t.key} colors={draft.colors} />
                    <p className="mt-2 text-sm font-bold">{t.name}</p>
                    <p className="text-xs text-muted-foreground">{t.description}</p>
                    {t.key === entry.default_template ? <p className="mt-1 text-[10px] font-semibold uppercase text-muted-foreground">Default</p> : null}
                  </button>
                );
              })}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-base"><Palette className="h-4 w-4" /> Colours</CardTitle>
            <CardDescription>
              Pick a colour or type a hex code. Colours behind white text must stay dark enough to read.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {colorKeys.map((key) => (
              <div key={key} className="space-y-1">
                <Label htmlFor={`c-${key}`} className="text-xs font-semibold">{entry.color_labels?.[key] ?? key}</Label>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    aria-label={`${entry.color_labels?.[key] ?? key} picker`}
                    value={draft.colors[key]}
                    onChange={(e) => setColor(key, e.target.value)}
                    className="h-9 w-12 cursor-pointer rounded border bg-transparent p-0.5"
                  />
                  <Input
                    id={`c-${key}`}
                    value={hexText[key] ?? ""}
                    onChange={(e) => setColor(key, e.target.value.trim())}
                    className={cn("h-9 max-w-[8.5rem] font-mono text-sm", !/^#[0-9a-fA-F]{6}$/.test(hexText[key] ?? "") && "border-destructive")}
                    maxLength={7}
                    spellCheck={false}
                  />
                  {draft.colors[key] !== entry.default_colors[key] ? (
                    <button type="button" className="text-xs text-muted-foreground underline" onClick={() => setColor(key, entry.default_colors[key])}>
                      default
                    </button>
                  ) : null}
                </div>
                {problems[key] ? <p className="text-xs font-medium text-destructive">{problems[key]}</p> : null}
              </div>
            ))}
            {entry.key === "report_card" || entry.key === "transcript" ? (
              <p className="rounded-md bg-muted p-2 text-xs text-muted-foreground">
                Marks below 10/20 are always shown in red. That red cannot be changed or used as a school colour on
                academic documents.
              </p>
            ) : null}
          </CardContent>
        </Card>

        <div className="flex flex-wrap gap-2">
          <Button onClick={save} disabled={!dirty || hasProblem || busy !== null}>
            {busy === "save" ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
            Save
          </Button>
          <Button variant="outline" onClick={restoreDefaults} disabled={isDefault || busy !== null}>
            <RotateCcw className="mr-2 h-4 w-4" /> Restore defaults
          </Button>
          {dirty ? (
            <Button variant="ghost" onClick={() => { setDraft(saved); setHexText({ ...saved.colors }); }} disabled={busy !== null}>
              Discard changes
            </Button>
          ) : null}
        </div>
        {dirty ? <p className="text-xs text-muted-foreground">You have unsaved changes. Restoring defaults takes effect when you save.</p> : null}
      </div>

      <div className="2xl:col-span-3">
        <LivePreview type={entry.key} style={previewStyle} level={level} />
      </div>
    </div>
  );
}

/** A tiny schematic of a template, in the draft colours. */
function TemplateThumb({ template, colors }: { template: string; colors: DocumentColors }) {
  const band = ["banner", "modern", "contemporary", "school_colour"].includes(template);
  const minimal = template === "minimal";
  return (
    <div className="h-16 w-full overflow-hidden rounded border bg-white p-1.5" aria-hidden>
      <div className="h-3 w-full rounded-sm" style={{ background: band ? colors.primary : "transparent", borderBottom: band ? "none" : `2px solid ${minimal ? "#94a3b8" : colors.primary}` }} />
      <div className="mt-1 h-2 w-full" style={{ background: minimal ? "#e2e8f0" : colors.table_header }} />
      <div className="mt-1 space-y-0.5">
        {[0, 1, 2].map((i) => (
          <div key={i} className="h-1 w-full rounded-sm" style={{ background: i === 1 && !minimal ? colors.secondary : "#e2e8f0" }} />
        ))}
      </div>
      <div className="mt-1 h-1 w-1/3 rounded-sm" style={{ background: minimal ? "#cbd5e1" : colors.accent }} />
    </div>
  );
}

function LivePreview({ type, style, level }: { type: DocumentLibraryEntry["key"]; style: DocumentStyle; level: "basic" | "secondary" | "higher" }) {
  const [render, setRender] = useState<PreviewRender | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const urlRef = useRef<string | null>(null);
  const styleKey = JSON.stringify(style);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    // A short pause so dragging the colour picker does not rebuild on every step.
    const timer = window.setTimeout(async () => {
      try {
        const next = await buildDocumentPreview(type, JSON.parse(styleKey), level);
        if (cancelled) {
          if (next.kind === "pdf") URL.revokeObjectURL(next.url);
          return;
        }
        if (urlRef.current) URL.revokeObjectURL(urlRef.current);
        urlRef.current = next.kind === "pdf" ? next.url : null;
        setRender(next);
        setError("");
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : "The preview could not be drawn.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }, 300);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [type, styleKey, level]);

  useEffect(() => () => { if (urlRef.current) URL.revokeObjectURL(urlRef.current); }, []);

  return (
    <Card className="overflow-hidden">
      <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0 border-b bg-amber-50 py-3">
        <div>
          <CardTitle className="text-sm">Live preview</CardTitle>
          <CardDescription className="text-xs font-semibold text-amber-800">
            SAMPLE DATA: fictional students and figures, not a real record.
          </CardDescription>
        </div>
        {loading ? <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" /> : null}
      </CardHeader>
      <CardContent className="bg-slate-100 p-3" data-testid="document-preview">
        {error ? (
          <p className="p-6 text-sm text-destructive">{error}</p>
        ) : !render ? (
          <div className="flex h-[70vh] items-center justify-center text-sm text-muted-foreground">Drawing the preview…</div>
        ) : render.kind === "html" ? (
          <iframe
            title="Document preview"
            srcDoc={render.html}
            className="h-[78vh] w-full rounded border bg-white"
            sandbox="allow-same-origin"
          />
        ) : render.kind === "pdf" ? (
          <div className="space-y-2">
            <iframe title="Document preview" src={`${render.url}#toolbar=1&view=FitH`} className="h-[78vh] w-full rounded border bg-white" />
            <p className="text-xs text-muted-foreground">
              Preview blank on your device?{" "}
              <a href={render.url} target="_blank" rel="noreferrer" className="font-semibold text-primary underline">
                Open the sample PDF in a new tab
              </a>
              .
            </p>
          </div>
        ) : (
          <div className="flex min-h-[50vh] items-start justify-center overflow-auto p-4">{render.node}</div>
        )}
      </CardContent>
    </Card>
  );
}
