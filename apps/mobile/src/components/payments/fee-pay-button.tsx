"use client";

import { useState } from "react";
import { ExternalLink, Loader2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { useI18n } from "@/lib/i18n-context";
import { feesService } from "@/lib/api/services/fees.service";
import { externalFeeLinksEnabled, isFeePayUrl, openFeePaymentLink } from "@/lib/platform-capabilities";

/**
 * "Pay" for SCHOOL FEES only (a real-world service, so Google Play allows it).
 *
 * It asks our own backend for a one-time pay link, then opens the returned
 * page in the device's system browser. The payment itself happens on that web
 * page; this app never collects money and never calls a gateway. Digital
 * items (AI credits, subscription, donations) have no equivalent button.
 */
export function FeePayButton({
  studentId,
  label,
  className,
}: {
  studentId: string;
  label?: string;
  className?: string;
}) {
  const { language } = useI18n();
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);
  const fr = language === "fr";
  if (!externalFeeLinksEnabled() || !studentId) return null;

  const onClick = async () => {
    setBusy(true);
    try {
      const link = await feesService.createPayLink(studentId);
      if (!(Number(link?.amount_due) > 0)) {
        toast({ title: fr ? "Aucun montant a payer." : "Nothing is due right now." });
        return;
      }
      if (!isFeePayUrl(link.url)) throw new Error("Unexpected pay link");
      await openFeePaymentLink(link.url);
    } catch {
      toast({
        variant: "destructive",
        title: fr ? "Cette action n'est pas disponible pour le moment." : "This action is not available right now.",
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Button type="button" className={className} onClick={() => void onClick()} disabled={busy}>
      {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <ExternalLink className="mr-2 h-4 w-4" />}
      {label ?? (fr ? "Payer" : "Pay")}
    </Button>
  );
}
