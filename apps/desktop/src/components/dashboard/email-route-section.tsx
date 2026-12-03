"use client";

/**
 * CEO/CTO only: choose how EduIgnite sends email. Brevo is the default; when it is not working, type the address and app
 * password of a mailbox and tap the switch. The server checks the mailbox first (nothing is saved if it refuses), then every
 * email that failed to go out is sent, in each school's own language (French, English, or both for a bilingual school).
 */

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Loader2, Mail, Send } from "lucide-react";

import { apiClient } from "@/lib/api/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";

type Route = {
  provider: "brevo" | "smtp";
  smtp_email: string;
  smtp_password_set: boolean;
  smtp_host: string;
  smtp_port: number | null;
  brevo_key_set: boolean;
  outbox: { waiting: number; sent: number; gave_up: number };
};

export function EmailRouteSection() {
  const { toast } = useToast();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [host, setHost] = useState("");
  const [port, setPort] = useState("");
  const [advanced, setAdvanced] = useState(false);
  const [busy, setBusy] = useState<"smtp" | "brevo" | "resend" | null>(null);

  const q = useQuery<Route>({
    queryKey: ["email-route"],
    queryFn: async () => (await apiClient.get("/platform/email-provider/")).data as Route,
  });
  const s = q.data;

  const call = async (kind: "smtp" | "brevo" | "resend") => {
    setBusy(kind);
    try {
      const body =
        kind === "smtp"
          ? { provider: "smtp", email: email.trim() || s?.smtp_email, password, host: host.trim(), port: port.trim() }
          : kind === "brevo"
            ? { provider: "brevo" }
            : { action: "resend" };
      const { data } = await apiClient.post("/platform/email-provider/", body);
      const c = data.catch_up;
      toast({
        title: kind === "smtp" ? "Switched to the mailbox" : kind === "brevo" ? "Switched to Brevo" : "Sending what was waiting",
        description:
          data.detail ||
          (data.result ? `${data.result.sent} sent, ${data.result.remaining} still waiting.` : "") +
            (c ? ` ${c.total} missed welcome emails were found and are being sent.` : ""),
      });
      setPassword("");
      await q.refetch();
    } catch (e: any) {
      toast({ variant: "destructive", title: "Not switched", description: e?.response?.data?.detail || "Please try again." });
    } finally {
      setBusy(null);
    }
  };

  const usingMailbox = s?.provider === "smtp";

  return (
    <div className="space-y-3 rounded-2xl border border-slate-200 p-4">
      <div className="flex items-center justify-between gap-3">
        <p className="flex items-center gap-2 text-sm font-black uppercase tracking-wide text-primary">
          <Mail className="h-4 w-4 text-secondary" /> Email route
        </p>
        <span className={`rounded-full px-2.5 py-0.5 text-[10px] font-black uppercase ${usingMailbox ? "bg-blue-100 text-blue-700" : "bg-green-100 text-green-700"}`}>
          {usingMailbox ? `mailbox · ${s?.smtp_email}` : "Brevo"}
        </span>
      </div>
      <p className="text-[12px] text-muted-foreground">
        If Brevo is not sending, use a mailbox instead: enter its address and its app password, then tap <b>Switch to this mailbox</b>.
        The mailbox is tested first. Then every email that did not go out is sent, in French for a francophone school, English for an
        anglophone school, and both for a bilingual school.
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="smtp-email">Mailbox address</Label>
          <Input id="smtp-email" type="email" placeholder={s?.smtp_email || "info@yourdomain.com"} value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="off" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="smtp-password">App password</Label>
          <Input id="smtp-password" type="password" placeholder={s?.smtp_password_set ? "Saved. Type to change it" : "The 12 to 16 character app password"} value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" />
        </div>
      </div>
      <button type="button" className="text-[11px] font-semibold text-primary underline" onClick={() => setAdvanced((v) => !v)}>
        {advanced ? "Hide" : "Show"} server settings (only if the switch fails)
      </button>
      {advanced && (
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="smtp-host">Mail server</Label>
            <Input id="smtp-host" placeholder={s?.smtp_host || "worked out from the address"} value={host} onChange={(e) => setHost(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="smtp-port">Port</Label>
            <Input id="smtp-port" inputMode="numeric" placeholder={s?.smtp_port ? String(s.smtp_port) : "587"} value={port} onChange={(e) => setPort(e.target.value)} />
          </div>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Button onClick={() => call("smtp")} disabled={busy !== null || (!email.trim() && !s?.smtp_email) || (!password && !s?.smtp_password_set)}>
          {busy === "smtp" ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Send className="mr-2 h-4 w-4" />}
          Switch to this mailbox
        </Button>
        {usingMailbox && (
          <Button variant="outline" onClick={() => call("brevo")} disabled={busy !== null}>
            {busy === "brevo" && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Switch back to Brevo
          </Button>
        )}
        <Button variant="outline" onClick={() => call("resend")} disabled={busy !== null || !s?.outbox.waiting}>
          {busy === "resend" && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Send waiting emails now
        </Button>
      </div>
      <p className="text-[11px] text-muted-foreground">
        Waiting to be sent: <b>{s?.outbox.waiting ?? 0}</b> · sent after a failure: <b>{s?.outbox.sent ?? 0}</b>
        {s?.outbox.gave_up ? <> · gave up: <b>{s.outbox.gave_up}</b></> : null}. The password is stored on the server and never shown again.
      </p>
    </div>
  );
}
