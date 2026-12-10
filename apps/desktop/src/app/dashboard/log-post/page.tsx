"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  ExternalLink,
  Eye,
  FileText,
  ImageIcon,
  Loader2,
  PenTool,
  Pencil,
  Plus,
  Save,
  Send,
  Trash2,
  Type,
  Video,
  X,
} from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { useI18n } from "@/lib/i18n-context";
import { useBlogs } from "@/lib/hooks";
import { communityService } from "@/lib/api/services/community.service";
import type { CommunityBlog } from "@/lib/api/types";
import { Card, CardContent, CardFooter, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { fileToDataUrl, getApiErrorMessage } from "@/lib/api/errors";
import { validateImageFile } from "@/lib/upload-validation";
import { VideoEmbed } from "@/components/shared/video-embed";
import { parseVideoLink, videoThumbnail } from "@/lib/video-links";

type Draft = { title: string; image: string; video_url: string; paragraphs: string[] };

const EMPTY: Draft = { title: "", image: "", video_url: "", paragraphs: [""] };

/** What would be saved: trimmed, without empty paragraphs. */
function clean(draft: Draft) {
  return {
    title: draft.title.trim(),
    image: draft.image.trim(),
    video_url: draft.video_url.trim(),
    paragraphs: draft.paragraphs.map((p) => p.trim()).filter(Boolean),
  };
}

const sameContent = (a: Draft, b: Draft) => JSON.stringify(clean(a)) === JSON.stringify(clean(b));

function toDraft(blog: CommunityBlog): Draft {
  return {
    title: blog.title || "",
    image: blog.image || "",
    video_url: blog.video_url || "",
    paragraphs: Array.isArray(blog.paragraphs) && blog.paragraphs.length ? [...blog.paragraphs] : [""],
  };
}

function useDebounced<T>(value: T, ms: number) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(value), ms);
    return () => window.clearTimeout(timer);
  }, [value, ms]);
  return debounced;
}

type Busy = null | "publish" | "repost" | "save" | "publish-draft" | "delete";

export default function LogPostPage() {
  const { user, addCommunityBlog, updateCommunityBlog, deleteCommunityBlog } = useAuth();
  const { language } = useI18n();
  const tr = (en: string, fr: string) => (language === "fr" ? fr : en);
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const composerRef = useRef<HTMLDivElement | null>(null);

  const { data: blogsPage, isLoading: postsLoading } = useBlogs({ page_size: 100 });
  const posts = blogsPage?.results ?? [];

  const [draft, setDraft] = useState<Draft>(EMPTY);
  // The post this composer is working on: the one just posted, or one opened with Edit.
  const [bound, setBound] = useState<CommunityBlog | null>(null);
  const [savedDraft, setSavedDraft] = useState<Draft>(EMPTY);
  const [justPosted, setJustPosted] = useState(false);
  const [busy, setBusy] = useState<Busy>(null);
  const [isReadingImage, setIsReadingImage] = useState(false);
  const [confirmRepost, setConfirmRepost] = useState(false);
  // Kept after the box closes, so its text does not empty while it fades out.
  const [deleteTarget, setDeleteTarget] = useState<CommunityBlog | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const askDelete = (blog: CommunityBlog) => {
    setDeleteTarget(blog);
    setDeleteOpen(true);
  };
  // Switching to another post (or a new one) while there are unsaved changes.
  const [pendingSwitch, setPendingSwitch] = useState<{ to: CommunityBlog | null } | null>(null);

  const values = clean(draft);
  const dirty = !sameContent(draft, bound ? savedDraft : EMPTY);
  const complete = Boolean(values.title && values.paragraphs.length);
  const previewVideo = useDebounced(values.video_url, 600);
  const videoLink = values.video_url ? parseVideoLink(values.video_url) : null;

  const refreshPosts = () => queryClient.invalidateQueries({ queryKey: ["community", "blogs"] });

  const describeError = (error: unknown, fallback: string) =>
    getApiErrorMessage(error, fallback);

  /* ----------------------------------------------------------- editing */

  const setField = <K extends keyof Draft>(key: K, value: Draft[K]) => setDraft((prev) => ({ ...prev, [key]: value }));

  const setParagraph = (index: number, value: string) =>
    setDraft((prev) => ({ ...prev, paragraphs: prev.paragraphs.map((p, i) => (i === index ? value : p)) }));

  const addParagraph = () => setDraft((prev) => ({ ...prev, paragraphs: [...prev.paragraphs, ""] }));

  const removeParagraph = (index: number) =>
    setDraft((prev) => ({
      ...prev,
      paragraphs: prev.paragraphs.length === 1 ? [""] : prev.paragraphs.filter((_, i) => i !== index),
    }));

  const handleImageFile = async (file?: File) => {
    if (!file) return;
    const problem = validateImageFile(file, "blog image");
    if (problem) {
      toast({ variant: "destructive", title: tr("Image not accepted", "Image refusée"), description: problem });
      return;
    }
    setIsReadingImage(true);
    try {
      setField("image", await fileToDataUrl(file));
    } catch (error) {
      toast({ variant: "destructive", title: tr("Image upload failed", "Échec de l'image"), description: describeError(error, "Could not read that image file.") });
    } finally {
      setIsReadingImage(false);
    }
  };

  const open = (blog: CommunityBlog | null) => {
    setBound(blog);
    const next = blog ? toDraft(blog) : EMPTY;
    setDraft(next);
    setSavedDraft(next);
    setJustPosted(false);
    composerRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const requestOpen = (blog: CommunityBlog | null) => {
    if (dirty) setPendingSwitch({ to: blog });
    else open(blog);
  };

  const checkComplete = () => {
    if (!values.title) {
      toast({ variant: "destructive", title: tr("Add a title", "Ajoutez un titre"), description: tr("Every post needs a title.", "Chaque article a besoin d'un titre.") });
      return false;
    }
    if (!values.paragraphs.length) {
      toast({ variant: "destructive", title: tr("Add some content", "Ajoutez du contenu"), description: tr("Write at least one paragraph.", "Écrivez au moins un paragraphe.") });
      return false;
    }
    return true;
  };

  /* ---------------------------------------------------------- actions */

  const publishNew = async (asCopy: boolean) => {
    if (!user || !checkComplete()) return;
    setBusy(asCopy ? "repost" : "publish");
    try {
      const created = await addCommunityBlog({
        title: values.title,
        senderName: user.name,
        senderRole: user.role,
        senderAvatar: user.avatar || "",
        image: values.image || undefined,
        video_url: values.video_url || undefined,
        paragraphs: values.paragraphs,
      });
      setBound(created);
      const next = toDraft(created);
      setDraft(next);
      setSavedDraft(next);
      setJustPosted(true);
      refreshPosts();
      toast({
        title: created.is_published === false ? tr("Saved as a draft", "Enregistré en brouillon") : tr("Posted", "Publié"),
        description:
          created.is_published === false
            ? tr("A founder needs to publish it before it shows on the blog.", "Un fondateur doit le publier pour qu'il apparaisse sur le blog.")
            : tr(`“${created.title}” is now live on the blog.`, `« ${created.title} » est maintenant en ligne sur le blog.`),
      });
    } catch (error) {
      toast({ variant: "destructive", title: tr("Could not post", "Publication impossible"), description: describeError(error, "We could not publish this post right now.") });
    } finally {
      setBusy(null);
    }
  };

  const saveChanges = async () => {
    if (!bound || !checkComplete()) return;
    setBusy("save");
    try {
      const saved = await updateCommunityBlog(bound.id, {
        title: values.title,
        image: values.image,
        video_url: values.video_url,
        paragraphs: values.paragraphs,
      });
      setBound(saved);
      const next = toDraft(saved);
      setDraft(next);
      setSavedDraft(next);
      refreshPosts();
      toast({
        title: tr("Changes saved", "Modifications enregistrées"),
        description: saved.is_published
          ? tr("The public blog shows them within a minute.", "Le blog public les affiche en moins d'une minute.")
          : tr("Still a draft: publish it when it is ready.", "Toujours un brouillon : publiez-le quand il est prêt."),
      });
    } catch (error) {
      toast({ variant: "destructive", title: tr("Could not save", "Enregistrement impossible"), description: describeError(error, "We could not save your changes.") });
    } finally {
      setBusy(null);
    }
  };

  const publishDraft = async () => {
    if (!bound) return;
    setBusy("publish-draft");
    try {
      const published = await communityService.publishBlog(bound.id);
      setBound(published);
      setJustPosted(true);
      refreshPosts();
      toast({ title: tr("Posted", "Publié"), description: tr(`“${published.title}” is now live on the blog.`, `« ${published.title} » est maintenant en ligne sur le blog.`) });
    } catch (error) {
      toast({ variant: "destructive", title: tr("Could not post", "Publication impossible"), description: describeError(error, "We could not publish this post right now.") });
    } finally {
      setBusy(null);
    }
  };

  const removePost = async (blog: CommunityBlog) => {
    setBusy("delete");
    try {
      await deleteCommunityBlog(blog.id);
      if (bound?.id === blog.id) open(null);
      refreshPosts();
      toast({ title: tr("Post deleted", "Article supprimé"), description: tr(`“${blog.title}” is no longer on the blog.`, `« ${blog.title} » n'est plus sur le blog.`) });
    } catch (error) {
      toast({ variant: "destructive", title: tr("Could not delete", "Suppression impossible"), description: describeError(error, "We could not delete this post.") });
    } finally {
      setBusy(null);
      setDeleteOpen(false);
    }
  };

  // The one big button: publish a new post, save changes, publish a draft,
  // or - once posted - say so and ask before posting the same thing twice.
  const primary = (() => {
    if (!bound) return { kind: "publish" as const, label: tr("Publish to the blog", "Publier sur le blog"), icon: Send };
    if (dirty) return { kind: "save" as const, label: tr("Save changes", "Enregistrer les modifications"), icon: Save };
    if (bound.is_published === false) return { kind: "publish-draft" as const, label: tr("Publish now", "Publier maintenant"), icon: Send };
    return { kind: "posted" as const, label: tr("Posted", "Publié"), icon: CheckCircle2 };
  })();

  const onPrimary = () => {
    if (primary.kind === "publish") return void publishNew(false);
    if (primary.kind === "save") return void saveChanges();
    if (primary.kind === "publish-draft") return void publishDraft();
    setConfirmRepost(true);
  };

  const postUrl = (blog: CommunityBlog | null) => (blog?.slug ? `/blog/${blog.slug}` : null);

  const copyLink = async (blog: CommunityBlog) => {
    const path = postUrl(blog);
    if (!path) return;
    try {
      await navigator.clipboard.writeText(`${window.location.origin}${path}`);
      toast({ title: tr("Link copied", "Lien copié") });
    } catch {
      toast({ variant: "destructive", title: tr("Copy failed", "Copie impossible") });
    }
  };

  const sortedPosts = useMemo(
    () =>
      [...posts].sort((a, b) => {
        const time = (p: CommunityBlog) => new Date(p.published_at || p.created_at || 0).getTime();
        return time(b) - time(a);
      }),
    [posts],
  );

  const formatDate = (value?: string | null) =>
    value ? new Date(value).toLocaleDateString(language === "fr" ? "fr-FR" : "en-GB", { day: "numeric", month: "short", year: "numeric" }) : "";

  const PrimaryIcon = primary.icon;
  const working = busy !== null;

  return (
    <div className="mx-auto max-w-6xl space-y-10 pb-16">
      <div className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
        <div>
          <h1 className="flex items-center gap-3 font-headline text-3xl font-bold text-primary">
            <span className="rounded-xl bg-primary p-2 text-white shadow-lg">
              <PenTool className="h-6 w-6 text-secondary" />
            </span>
            {tr("Log Post", "Poster un Log")}
          </h1>
          <p className="mt-1 text-muted-foreground">
            {tr(
              "Write a post for the EduIgnite blog. Once posted, you can still edit or delete it.",
              "Écrivez un article pour le blog EduIgnite. Une fois publié, vous pouvez encore le modifier ou le supprimer.",
            )}
          </p>
        </div>
        {bound ? (
          <Button variant="outline" className="gap-2 rounded-xl font-bold" onClick={() => requestOpen(null)} disabled={working}>
            <Plus className="h-4 w-4" />
            {tr("Write a new post", "Écrire un nouvel article")}
          </Button>
        ) : null}
      </div>

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        {/* ------------------------------------------------ composer */}
        <div ref={composerRef} className="scroll-mt-24 lg:col-span-7">
          <Card className="overflow-hidden rounded-[2rem] border-none bg-white shadow-xl">
            <CardHeader className="space-y-3 bg-primary p-7 text-white">
              <div className="flex flex-wrap items-center gap-2">
                <CardTitle className="text-xl font-black uppercase tracking-tight">
                  {bound ? tr("Editing a post", "Modification d'un article") : tr("New post", "Nouvel article")}
                </CardTitle>
                {bound ? (
                  bound.is_published === false ? (
                    <Badge className="border-none bg-amber-400 text-[10px] font-black uppercase text-amber-950">{tr("Draft", "Brouillon")}</Badge>
                  ) : (
                    <Badge className="gap-1 border-none bg-emerald-400 text-[10px] font-black uppercase text-emerald-950">
                      <CheckCircle2 className="h-3 w-3" /> {tr("Posted", "Publié")}
                    </Badge>
                  )
                ) : null}
              </div>
              <CardDescription className="text-white/70">
                {bound
                  ? tr("Changes stay private until you save them.", "Les modifications restent privées tant que vous ne les enregistrez pas.")
                  : tr("A title, optional picture or video, and your paragraphs.", "Un titre, une image ou vidéo facultative, et vos paragraphes.")}
              </CardDescription>
            </CardHeader>

            {bound && justPosted && !dirty && bound.is_published !== false ? (
              <div className="flex flex-col gap-3 border-b border-emerald-100 bg-emerald-50 px-7 py-4 sm:flex-row sm:items-center sm:justify-between" role="status">
                <p className="flex items-center gap-2 text-sm font-bold text-emerald-900">
                  <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600" />
                  {tr("Posted to the blog.", "Publié sur le blog.")}
                </p>
                <div className="flex flex-wrap gap-2">
                  {postUrl(bound) ? (
                    <Button size="sm" variant="outline" className="h-8 gap-1.5 rounded-lg border-emerald-200 bg-white font-bold text-emerald-900" asChild>
                      <a href={postUrl(bound)!} target="_blank" rel="noopener noreferrer">
                        <ExternalLink className="h-3.5 w-3.5" /> {tr("View post", "Voir l'article")}
                      </a>
                    </Button>
                  ) : null}
                  <Button size="sm" variant="outline" className="h-8 gap-1.5 rounded-lg border-emerald-200 bg-white font-bold text-emerald-900" onClick={() => open(null)}>
                    <Plus className="h-3.5 w-3.5" /> {tr("Write another", "En écrire un autre")}
                  </Button>
                </div>
              </div>
            ) : null}

            <CardContent className="space-y-7 p-7">
              <div className="space-y-2">
                <Label htmlFor="post-title" className="ml-1 flex items-center gap-2 text-[10px] font-black uppercase tracking-widest text-muted-foreground">
                  <Type className="h-3.5 w-3.5" /> {tr("Title", "Titre")}
                </Label>
                <Input
                  id="post-title"
                  value={draft.title}
                  onChange={(e) => setField("title", e.target.value)}
                  placeholder={tr("e.g. Report cards are now online", "ex. Les bulletins sont maintenant en ligne")}
                  className="h-12 rounded-xl border-none bg-accent/30 font-bold text-primary"
                />
              </div>

              <div className="space-y-2">
                <Label className="ml-1 flex items-center gap-2 text-[10px] font-black uppercase tracking-widest text-muted-foreground">
                  <ImageIcon className="h-3.5 w-3.5" /> {tr("Feature picture (optional)", "Image principale (facultative)")}
                </Label>
                {draft.image ? (
                  <div className="relative overflow-hidden rounded-2xl border bg-accent/20">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={draft.image} alt="" className="max-h-56 w-full object-cover" />
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      className="absolute right-2 top-2 h-8 gap-1 rounded-lg bg-white/95 font-bold shadow"
                      onClick={() => setField("image", "")}
                    >
                      <X className="h-3.5 w-3.5" /> {tr("Remove", "Retirer")}
                    </Button>
                  </div>
                ) : (
                  <div className="grid gap-3">
                    <Input
                      type="file"
                      accept="image/*"
                      onChange={(e) => handleImageFile(e.target.files?.[0])}
                      disabled={isReadingImage}
                      className="h-12 rounded-xl border-none bg-accent/30 file:mr-4 file:rounded-lg file:border-0 file:bg-primary file:px-4 file:py-2 file:text-xs file:font-bold file:text-white"
                    />
                    <Input
                      value={draft.image}
                      onChange={(e) => setField("image", e.target.value)}
                      placeholder={tr("Or paste a picture link (https://…)", "Ou collez le lien d'une image (https://…)")}
                      className="h-12 rounded-xl border-none bg-accent/30"
                    />
                  </div>
                )}
              </div>

              <div className="space-y-2">
                <Label htmlFor="post-video" className="ml-1 flex items-center gap-2 text-[10px] font-black uppercase tracking-widest text-muted-foreground">
                  <Video className="h-3.5 w-3.5" /> {tr("Video (optional)", "Vidéo (facultative)")}
                </Label>
                <Input
                  id="post-video"
                  value={draft.video_url}
                  onChange={(e) => setField("video_url", e.target.value)}
                  placeholder={tr("YouTube, Vimeo or MP4 link", "Lien YouTube, Vimeo ou MP4")}
                  className="h-12 rounded-xl border-none bg-accent/30"
                />
                {values.video_url && (!videoLink || videoLink.kind === "other") ? (
                  <p className="ml-1 flex items-start gap-1.5 text-xs font-medium text-amber-700">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    {tr(
                      "This is not a YouTube, Vimeo or video file link, so it cannot play in the post. Readers get a button to open it instead.",
                      "Ce n'est pas un lien YouTube, Vimeo ou fichier vidéo : il ne peut pas être lu dans l'article. Les lecteurs auront un bouton pour l'ouvrir.",
                    )}
                  </p>
                ) : (
                  <p className="ml-1 text-xs text-muted-foreground">
                    {tr(
                      "It plays in the post, starting by itself (muted) when readers scroll to it.",
                      "Elle se lit dans l'article et démarre seule (sans le son) quand le lecteur y arrive.",
                    )}
                  </p>
                )}
              </div>

              <div className="space-y-4">
                <div className="flex items-center justify-between border-b border-accent pb-2">
                  <Label className="flex items-center gap-2 text-[10px] font-black uppercase tracking-widest text-muted-foreground">
                    <FileText className="h-3.5 w-3.5" /> {tr("Paragraphs", "Paragraphes")}
                  </Label>
                  <Button variant="ghost" size="sm" className="h-7 gap-1 text-[10px] font-black uppercase" onClick={addParagraph}>
                    <Plus className="h-3 w-3" /> {tr("Add paragraph", "Ajouter un paragraphe")}
                  </Button>
                </div>
                {draft.paragraphs.map((paragraph, index) => (
                  <div key={index} className="group relative">
                    <Textarea
                      value={paragraph}
                      onChange={(e) => setParagraph(index, e.target.value)}
                      placeholder={tr(`Paragraph ${index + 1}…`, `Paragraphe ${index + 1}…`)}
                      aria-label={tr(`Paragraph ${index + 1}`, `Paragraphe ${index + 1}`)}
                      className="min-h-[120px] rounded-2xl border-none bg-accent/30 p-5 leading-relaxed shadow-inner focus-visible:ring-primary"
                    />
                    {draft.paragraphs.length > 1 ? (
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={tr(`Remove paragraph ${index + 1}`, `Retirer le paragraphe ${index + 1}`)}
                        className="absolute right-2 top-2 h-8 w-8 rounded-full bg-white text-destructive opacity-100 shadow-sm transition-opacity md:opacity-0 md:group-hover:opacity-100 md:focus-visible:opacity-100"
                        onClick={() => removeParagraph(index)}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    ) : null}
                  </div>
                ))}
              </div>
            </CardContent>

            <CardFooter className="flex flex-col gap-3 border-t border-accent bg-accent/20 p-7">
              <Button
                className={cn(
                  "h-14 w-full gap-3 rounded-2xl text-sm font-black uppercase shadow-xl transition-all active:scale-[0.98]",
                  primary.kind === "posted" ? "bg-emerald-600 text-white hover:bg-emerald-700" : "bg-primary text-white hover:bg-primary/90",
                )}
                onClick={onPrimary}
                disabled={working || isReadingImage || (primary.kind !== "posted" && !complete)}
                aria-describedby={primary.kind === "posted" ? "posted-hint" : undefined}
              >
                {busy === "publish" || busy === "repost" || busy === "save" || busy === "publish-draft" ? (
                  <Loader2 className="h-5 w-5 animate-spin" />
                ) : (
                  <PrimaryIcon className="h-5 w-5" />
                )}
                {primary.label}
              </Button>
              {primary.kind === "posted" ? (
                <p id="posted-hint" className="text-center text-xs text-muted-foreground">
                  {tr("This post is live. Change anything above to edit it.", "Cet article est en ligne. Modifiez un champ ci-dessus pour le corriger.")}
                </p>
              ) : null}
              {bound ? (
                <div className="flex w-full flex-wrap items-center justify-between gap-2">
                  <Button variant="ghost" className="gap-2 font-bold text-destructive" onClick={() => askDelete(bound)} disabled={working}>
                    <Trash2 className="h-4 w-4" /> {tr("Delete this post", "Supprimer cet article")}
                  </Button>
                  {dirty ? (
                    <Button variant="ghost" className="gap-2 font-bold" onClick={() => setDraft(savedDraft)} disabled={working}>
                      <X className="h-4 w-4" /> {tr("Undo changes", "Annuler les modifications")}
                    </Button>
                  ) : null}
                </div>
              ) : null}
            </CardFooter>
          </Card>
        </div>

        {/* ------------------------------------------------ preview */}
        <div className="lg:col-span-5">
          <div className="space-y-6 lg:sticky lg:top-8">
            <Card className="space-y-5 rounded-[2rem] border-none bg-white p-7 shadow-sm">
              <div className="flex items-center gap-3 border-b pb-4">
                <Eye className="h-5 w-5 text-primary" />
                <h2 className="text-sm font-black uppercase tracking-widest text-primary">{tr("Preview", "Aperçu")}</h2>
              </div>
              {values.title ? (
                <h3 className="text-xl font-black leading-tight text-primary">{values.title}</h3>
              ) : (
                <p className="text-sm italic text-muted-foreground/60">{tr("Your title shows here.", "Votre titre s'affiche ici.")}</p>
              )}
              {values.image ? (
                <div className="aspect-video w-full overflow-hidden rounded-2xl border bg-accent shadow-inner">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={values.image} className="h-full w-full object-cover" alt="" />
                </div>
              ) : null}
              {previewVideo && parseVideoLink(previewVideo) ? (
                <div className="relative aspect-video w-full overflow-hidden rounded-2xl bg-black shadow-inner">
                  <VideoEmbed url={previewVideo} title={values.title || tr("Video", "Vidéo")} />
                </div>
              ) : null}
              <div className="space-y-3">
                {values.paragraphs.length ? (
                  values.paragraphs.map((p, i) => (
                    <p key={i} className="whitespace-pre-line border-l-2 border-primary/10 pl-4 text-sm leading-relaxed text-slate-600">
                      {p}
                    </p>
                  ))
                ) : (
                  <p className="text-xs italic text-muted-foreground/60">{tr("Start typing to see the preview…", "Commencez à écrire pour voir l'aperçu…")}</p>
                )}
              </div>
            </Card>
          </div>
        </div>
      </div>

      {/* -------------------------------------------------- posted blogs */}
      <section className="space-y-5" aria-labelledby="posted-heading">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 id="posted-heading" className="text-2xl font-black text-primary">{tr("Posted blogs", "Articles publiés")}</h2>
            <p className="text-sm text-muted-foreground">
              {tr("Edit or delete any post, even after it went live.", "Modifiez ou supprimez un article, même après sa publication.")}
            </p>
          </div>
          {posts.length ? (
            <Badge variant="outline" className="h-7 rounded-full border-primary/15 px-3 text-xs font-bold text-primary">
              {posts.length} {posts.length === 1 ? tr("post", "article") : tr("posts", "articles")}
            </Badge>
          ) : null}
        </div>

        {postsLoading ? (
          <div className="flex h-32 items-center justify-center">
            <Loader2 className="h-7 w-7 animate-spin text-primary/30" />
          </div>
        ) : sortedPosts.length === 0 ? (
          <Card className="rounded-[2rem] border-dashed bg-accent/10 p-10 text-center shadow-none">
            <FileText className="mx-auto h-8 w-8 text-muted-foreground/40" />
            <p className="mt-3 font-bold text-muted-foreground">{tr("No posts yet", "Aucun article pour l'instant")}</p>
            <p className="text-sm text-muted-foreground/70">{tr("Your first post will show here once it is posted.", "Votre premier article apparaîtra ici une fois publié.")}</p>
          </Card>
        ) : (
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-3">
            {sortedPosts.map((post) => {
              const picture = post.image || videoThumbnail(parseVideoLink(post.video_url));
              const isOpen = bound?.id === post.id;
              const live = post.is_published !== false;
              const link = postUrl(post);
              return (
                <Card
                  key={post.id}
                  className={cn(
                    "flex flex-col overflow-hidden rounded-[1.5rem] border bg-white shadow-sm transition-shadow hover:shadow-md",
                    isOpen ? "border-primary ring-2 ring-primary/20" : "border-slate-200",
                  )}
                >
                  <div className="relative aspect-[16/9] bg-gradient-to-br from-[#12314d] to-[#264D73]">
                    {picture ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={picture} alt="" loading="lazy" className="h-full w-full object-cover" />
                    ) : (
                      <PenTool className="absolute left-1/2 top-1/2 h-8 w-8 -translate-x-1/2 -translate-y-1/2 text-white/30" />
                    )}
                    {post.video_url ? (
                      <span className="absolute bottom-2 left-2 inline-flex items-center gap-1 rounded-full bg-black/65 px-2 py-0.5 text-[10px] font-black uppercase text-white">
                        <Video className="h-3 w-3" /> {tr("Video", "Vidéo")}
                      </span>
                    ) : null}
                    <span
                      className={cn(
                        "absolute right-2 top-2 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-black uppercase",
                        live ? "bg-emerald-500 text-white" : "bg-amber-400 text-amber-950",
                      )}
                    >
                      {live ? <CheckCircle2 className="h-3 w-3" /> : null}
                      {live ? tr("Posted", "Publié") : tr("Draft", "Brouillon")}
                    </span>
                  </div>
                  <div className="flex flex-1 flex-col gap-1 p-4">
                    <p className="line-clamp-2 font-black leading-snug text-primary">{post.title}</p>
                    <p className="text-xs text-muted-foreground">
                      {formatDate(post.published_at || post.created_at)}
                      {typeof post.view_count === "number" ? ` · ${post.view_count} ${tr("views", "vues")}` : ""}
                      {post.author?.name && post.author.id !== user?.id ? ` · ${post.author.name}` : ""}
                    </p>
                    {isOpen ? (
                      <p className="mt-1 text-[11px] font-bold uppercase tracking-wider text-primary">{tr("Open in the editor", "Ouvert dans l'éditeur")}</p>
                    ) : null}
                  </div>
                  <div className="flex flex-wrap gap-2 border-t bg-accent/10 p-3">
                    <Button size="sm" variant="outline" className="h-9 flex-1 gap-1.5 rounded-xl font-bold text-primary" onClick={() => requestOpen(post)} disabled={working || isOpen}>
                      <Pencil className="h-3.5 w-3.5" /> {tr("Edit", "Modifier")}
                    </Button>
                    {live && link ? (
                      <>
                        <Button size="icon" variant="outline" className="h-9 w-9 rounded-xl" asChild>
                          <a href={link} target="_blank" rel="noopener noreferrer" aria-label={tr(`View “${post.title}” on the blog`, `Voir « ${post.title} » sur le blog`)}>
                            <ExternalLink className="h-4 w-4" />
                          </a>
                        </Button>
                        <Button size="icon" variant="outline" className="h-9 w-9 rounded-xl" onClick={() => copyLink(post)} aria-label={tr(`Copy the link to “${post.title}”`, `Copier le lien de « ${post.title} »`)}>
                          <Copy className="h-4 w-4" />
                        </Button>
                      </>
                    ) : null}
                    <Button
                      size="icon"
                      variant="outline"
                      className="h-9 w-9 rounded-xl text-destructive hover:bg-destructive/5 hover:text-destructive"
                      onClick={() => askDelete(post)}
                      disabled={working}
                      aria-label={tr(`Delete “${post.title}”`, `Supprimer « ${post.title} »`)}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </Card>
              );
            })}
          </div>
        )}
      </section>

      {/* Posting the same post twice. */}
      <AlertDialog open={confirmRepost} onOpenChange={setConfirmRepost}>
        <AlertDialogContent className="rounded-3xl">
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2">
              <CheckCircle2 className="h-5 w-5 text-emerald-600" />
              {tr("This blog post has already been posted", "Cet article a déjà été publié")}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {tr(
                `“${bound?.title ?? ""}” is already live on the blog. Do you want to post it again? That publishes a second copy of it.`,
                `« ${bound?.title ?? ""} » est déjà en ligne sur le blog. Voulez-vous le publier à nouveau ? Une deuxième copie sera publiée.`,
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{tr("No, keep one", "Non, en garder un")}</AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => {
                e.preventDefault();
                setConfirmRepost(false);
                void publishNew(true);
              }}
            >
              {tr("Yes, post it again", "Oui, le republier")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Deleting a post. */}
      <AlertDialog open={deleteOpen} onOpenChange={(openState) => busy !== "delete" && setDeleteOpen(openState)}>
        <AlertDialogContent className="rounded-3xl">
          <AlertDialogHeader>
            <AlertDialogTitle>{tr("Delete this post?", "Supprimer cet article ?")}</AlertDialogTitle>
            <AlertDialogDescription>
              {tr(
                `“${deleteTarget?.title ?? ""}” will be removed from the blog, with its comments and likes. This cannot be undone.`,
                `« ${deleteTarget?.title ?? ""} » sera retiré du blog, avec ses commentaires et ses mentions j'aime. Cette action est irréversible.`,
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy === "delete"}>{tr("Cancel", "Annuler")}</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              disabled={busy === "delete"}
              onClick={(e) => {
                e.preventDefault();
                if (deleteTarget) void removePost(deleteTarget);
              }}
            >
              {busy === "delete" ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Trash2 className="mr-2 h-4 w-4" />}
              {tr("Delete permanently", "Supprimer définitivement")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Leaving unsaved changes. */}
      <AlertDialog open={pendingSwitch !== null} onOpenChange={(openState) => !openState && setPendingSwitch(null)}>
        <AlertDialogContent className="rounded-3xl">
          <AlertDialogHeader>
            <AlertDialogTitle>{tr("Leave without saving?", "Quitter sans enregistrer ?")}</AlertDialogTitle>
            <AlertDialogDescription>
              {tr("The changes in the editor have not been saved or posted.", "Les modifications de l'éditeur n'ont été ni enregistrées ni publiées.")}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{tr("Keep editing", "Continuer")}</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                const target = pendingSwitch?.to ?? null;
                setPendingSwitch(null);
                open(target);
              }}
            >
              {tr("Discard changes", "Abandonner les modifications")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
