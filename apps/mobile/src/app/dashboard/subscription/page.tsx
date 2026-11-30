"use client";

import { useRouter } from "next/navigation";
import { AlertCircle, ArrowLeft, CheckCircle2, Clock, ShieldCheck, User, Wallet } from "lucide-react";

import { useAuth } from "@/lib/auth-context";
import { useI18n } from "@/lib/i18n-context";
import { usePlatformFees } from "@/lib/hooks/usePlatform";
import { getLicenseAccessState } from "@/lib/license";
import { cn } from "@/lib/utils";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

/**
 * Read-only subscription status for the Android app.
 *
 * Google Play only allows digital services to be sold through Play Billing, so
 * this screen has no payment form, no price, no payment instruction and no link
 * to pay elsewhere. It only says whether access is active.
 */
export default function SubscriptionPage() {
  const { user, platformSettings } = useAuth();
  const { language } = useI18n();
  const router = useRouter();
  const fr = language !== "en";
  const { data: platformFeesData } = usePlatformFees();

  const liveFees: Record<string, string> = {};
  ((platformFeesData as any)?.results ?? []).forEach((fee: any) => {
    if (fee?.role) liveFees[fee.role] = String(fee.amount ?? "0");
  });
  const mergedFees = { ...(platformSettings.fees || {}), ...liveFees };
  const deadline = platformSettings.paymentDeadline;
  const licenseState = getLicenseAccessState(user as any, { ...platformSettings, fees: mergedFees } as any);
  const status: "active" | "open" | "unavailable" =
    licenseState.feeAmount <= 0 || licenseState.isPaid ? "active" : licenseState.beforeDeadline ? "open" : "unavailable";

  const badge = status === "active" ? (fr ? "Actif" : "Active") : status === "open" ? (fr ? "En cours" : "In progress") : (fr ? "Indisponible" : "Unavailable");

  return (
    <div className="max-w-2xl mx-auto space-y-6 pb-20">
      <div className="flex items-center gap-4">
        <Button variant="ghost" size="icon" onClick={() => router.back()} className="rounded-full hover:bg-white shadow-sm shrink-0">
          <ArrowLeft className="w-5 h-5" />
        </Button>
        <h1 className="text-2xl font-bold text-primary font-headline flex items-center gap-3">
          <span className="p-2 bg-primary rounded-xl shadow-lg">
            <Wallet className="w-5 h-5 text-secondary" />
          </span>
          {fr ? "Abonnement" : "Subscription"}
        </h1>
        <Badge
          variant="outline"
          className={cn("ml-auto h-9 px-4 rounded-xl font-black uppercase tracking-widest", status === "active" ? "bg-green-100 text-green-700 border-none" : "border-primary/20 text-primary")}
        >
          {badge}
        </Badge>
      </div>

      <Card className="border-none shadow-xl overflow-hidden rounded-[2rem]">
        <CardHeader className="bg-primary p-6 text-white">
          <div className="flex items-center gap-4">
            <div className="p-3 bg-white/10 rounded-2xl">
              <ShieldCheck className="w-7 h-7 text-secondary" />
            </div>
            <div>
              <CardTitle className="text-xl font-black">{fr ? "Etat de l'acces" : "Access status"}</CardTitle>
              <CardDescription className="text-white/60">{fr ? "Acces a la plateforme" : "Platform access"}</CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent className="p-6 space-y-6">
          <div className="space-y-1">
            <p className="text-[10px] font-black uppercase text-muted-foreground tracking-widest">{fr ? "Votre role" : "Your role"}</p>
            <p className="text-lg font-bold text-primary flex items-center gap-2">
              <User className="w-5 h-5 text-secondary" />
              {user?.role?.replace("_", " ")}
            </p>
          </div>
          {deadline ? (
            <div className="space-y-1">
              <p className="text-[10px] font-black uppercase text-muted-foreground tracking-widest">{fr ? "Valide jusqu'au" : "Valid until"}</p>
              <p className="text-lg font-bold text-primary">{deadline}</p>
            </div>
          ) : null}

          {status === "unavailable" ? (
            <div className="p-5 bg-amber-50 rounded-2xl border border-amber-100 flex gap-4">
              <AlertCircle className="w-6 h-6 text-amber-600 shrink-0" />
              <p className="text-sm text-amber-900 leading-relaxed">
                {fr
                  ? "Cette fonction n'est pas disponible pour le moment. Veuillez contacter l'administrateur de votre ecole."
                  : "This feature is not available right now. Please contact your school administrator."}
              </p>
            </div>
          ) : status === "open" ? (
            <div className="p-5 bg-blue-50 rounded-2xl border border-blue-100 flex gap-4">
              <Clock className="w-6 h-6 text-blue-600 shrink-0" />
              <p className="text-sm text-blue-900 leading-relaxed">
                {fr ? "Votre acces reste ouvert pour le moment." : "Your access is open for now."}
              </p>
            </div>
          ) : (
            <div className="p-5 bg-green-50 rounded-2xl border border-green-100 flex gap-4">
              <CheckCircle2 className="w-6 h-6 text-green-600 shrink-0" />
              <p className="text-sm text-green-900 leading-relaxed">
                {fr ? "Votre acces est actif." : "Your access is active."}
              </p>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
