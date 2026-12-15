"use client";

import { useEffect, useState } from "react";
import { Check, Copy, KeyRound, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { getApiErrorMessage } from "@/lib/api/errors";
import { usersService } from "@/lib/api/services/users.service";

export interface PasswordResetTarget {
  id: string;
  name: string;
  matricule?: string;
}

/**
 * Issue a new password to someone who has lost theirs and no longer uses their
 * email: a teacher (by the principal) or a school administrator (by the
 * founders). Nothing changes until the confirm button; the new password is
 * then shown once. Stored passwords are hashed, so it cannot be shown again.
 */
export function PasswordResetDialog({
  person,
  onClose,
  roleNoun = "staff member",
}: {
  person: PasswordResetTarget | null;
  onClose: () => void;
  /** Used in the title, e.g. "teacher" or "school administrator". */
  roleNoun?: string;
}) {
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);
  const [issued, setIssued] = useState<{ password: string; matricule: string } | null>(null);
  const [error, setError] = useState("");
  // The person last opened. Kept while the dialog fades out, so its text does
  // not flip back to the confirmation step on the way out.
  const [shown, setShown] = useState<PasswordResetTarget | null>(person);

  useEffect(() => {
    if (!person) return;
    setShown(person);
    setIssued(null);
    setError("");
    setBusy(false);
    // A new id (or reopening after a close) starts a fresh reset.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [person?.id]);

  const confirm = async () => {
    if (!person) return;
    setBusy(true);
    setError("");
    try {
      const result = await usersService.adminResetPassword(person.id);
      setIssued({ password: result.password, matricule: result.matricule || person.matricule || "" });
    } catch (e) {
      setError(getApiErrorMessage(e, "Please try again."));
    } finally {
      setBusy(false);
    }
  };

  const copy = (text: string, what: string) => {
    void navigator.clipboard?.writeText(text);
    toast({ title: "Copied", description: `The ${what} is on your clipboard.` });
  };

  const name = shown?.name || "this person";

  return (
    <Dialog open={Boolean(person)} onOpenChange={(open) => { if (!open && !busy) onClose(); }}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-primary">
            <KeyRound className="h-5 w-5" /> Reset {roleNoun} password
          </DialogTitle>
          <DialogDescription>
            {issued
              ? `${name} signs in with this temporary password and must then choose their own.`
              : `Give ${name} a new password? Their current password stops working immediately, anyone signed in to the account is signed out, and they must choose their own password when they next sign in. No email is sent.`}
          </DialogDescription>
        </DialogHeader>

        {busy ? (
          <div className="flex items-center justify-center gap-3 py-10 text-muted-foreground">
            <Loader2 className="h-5 w-5 animate-spin text-primary" /> Generating...
          </div>
        ) : issued ? (
          <div className="space-y-4">
            {issued.matricule ? (
              <div className="flex items-center justify-between gap-3 rounded-2xl border bg-muted/30 px-4 py-3">
                <div className="min-w-0">
                  <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Matricule (sign-in ID)</p>
                  <p className="truncate font-mono text-base font-bold text-primary">{issued.matricule}</p>
                </div>
                <Button size="icon" variant="ghost" onClick={() => copy(issued.matricule, "matricule")} title="Copy matricule">
                  <Copy className="h-4 w-4" />
                </Button>
              </div>
            ) : null}
            <div className="rounded-2xl border border-primary/20 bg-primary/5 p-5 text-center">
              <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Temporary password</p>
              <p className="mt-1 font-mono text-2xl font-black tracking-wider text-primary">{issued.password}</p>
            </div>
            <Button variant="outline" className="w-full gap-2 rounded-xl" onClick={() => copy(issued.password, "password")}>
              <Copy className="h-4 w-4" /> Copy password
            </Button>
            <p className="text-xs leading-relaxed text-muted-foreground">
              Give it to {name} now. Passwords are stored hashed, so this value cannot be shown again; resetting
              again replaces it.
            </p>
          </div>
        ) : error ? (
          <p className="rounded-xl bg-red-50 p-3 text-sm font-medium text-red-700">{error}</p>
        ) : null}

        <DialogFooter>
          {issued ? (
            <Button onClick={onClose} className="gap-2">
              <Check className="h-4 w-4" /> Done
            </Button>
          ) : (
            <>
              <Button variant="outline" disabled={busy} onClick={onClose}>
                Cancel
              </Button>
              <Button disabled={busy || !person} onClick={() => void confirm()} className="gap-2">
                <KeyRound className="h-4 w-4" /> Generate new password
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
