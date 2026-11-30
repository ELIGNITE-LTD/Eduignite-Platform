"use client";

/**
 * "Copy payment link" and "Share on WhatsApp" for one student's pay link.
 * The link is created (or reused) on the first click, so nothing is issued
 * until somebody actually wants to share it.
 */

import { useState } from "react";
import { Copy, Loader2, MessageCircle } from "lucide-react";

import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { feesService } from "@/lib/api/services/fees.service";
import { whatsappShareUrl } from "@/lib/pay-link";

export function PayLinkActions({ studentId, studentName, fr = false }: { studentId: string; studentName: string; fr?: boolean }) {
  const { toast } = useToast();
  const [busy, setBusy] = useState<"copy" | "wa" | null>(null);

  async function getLink() {
    try {
      return (await feesService.createPayLink(studentId)).url;
    } catch {
      toast({
        variant: "destructive",
        title: fr ? "Lien indisponible" : "Could not create the link",
        description: fr ? "Reessayez dans un instant." : "Please try again in a moment.",
      });
      return null;
    }
  }

  async function copy() {
    setBusy("copy");
    const url = await getLink();
    if (url) {
      try {
        await navigator.clipboard.writeText(url);
        toast({ title: fr ? "Lien copie" : "Payment link copied", description: url });
      } catch {
        toast({ title: fr ? "Copiez ce lien" : "Copy this link", description: url });
      }
    }
    setBusy(null);
  }

  async function whatsapp() {
    setBusy("wa");
    const url = await getLink();
    if (url) window.open(whatsappShareUrl(studentName, url), "_blank", "noopener,noreferrer");
    setBusy(null);
  }

  return (
    <div className="flex flex-wrap items-center justify-end gap-2">
      <Button type="button" variant="outline" size="sm" className="rounded-xl font-bold" disabled={busy !== null} onClick={copy}>
        {busy === "copy" ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Copy className="mr-2 h-4 w-4" />}
        {fr ? "Copier le lien de paiement" : "Copy payment link"}
      </Button>
      <Button type="button" variant="outline" size="sm" className="rounded-xl font-bold" disabled={busy !== null} onClick={whatsapp}>
        {busy === "wa" ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <MessageCircle className="mr-2 h-4 w-4" />}
        {fr ? "Partager sur WhatsApp" : "Share on WhatsApp"}
      </Button>
    </div>
  );
}
