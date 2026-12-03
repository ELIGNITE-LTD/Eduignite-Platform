/**
 * Settings card for a school that works completely offline on a school computer: lets the administrator add other computers on the
 * school network (a one-time pairing code), see which are connected and remove one. Shown only on the school computer itself
 * (offline mode), to the school administrator.
 */
"use client";

import { Laptop, Network, Trash2 } from "lucide-react";
import { useCallback, useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { apiClient } from "@/lib/api/client";

type ServerStatus = { addresses: string[]; listening_on_network: boolean };
type Device = { id: string; name: string; paired_at: string; last_seen: string | null; revoked: boolean };

/** True only inside the desktop app when it keeps the school's records on this computer. */
export function isSchoolComputer(): boolean {
  if (typeof window === "undefined") return false;
  const runtime = (window as unknown as { eduigniteRuntime?: { mode?: string } }).eduigniteRuntime;
  return runtime?.mode === "offline";
}

function when(value: string | null): string {
  if (!value) return "never";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "never" : date.toLocaleString();
}

export function SchoolNetworkCard() {
  const [status, setStatus] = useState<ServerStatus | null>(null);
  const [devices, setDevices] = useState<Device[]>([]);
  const [code, setCode] = useState<{ code: string; expires_at: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      const [s, d] = await Promise.all([apiClient.get<ServerStatus>("/offline/server/status/"), apiClient.get<Device[]>("/offline/server/devices/")]);
      setStatus(s.data);
      setDevices((d.data || []).filter((device) => !device.revoked));
      setError("");
    } catch {
      setError("The school network settings could not be loaded.");
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const makeCode = async () => {
    setBusy(true);
    try {
      const { data } = await apiClient.post<{ code: string; expires_at: string }>("/offline/server/pairing-code/");
      setCode(data);
      setError("");
    } catch {
      setError("A pairing code could not be made. Try again.");
    } finally {
      setBusy(false);
    }
  };

  const remove = async (device: Device) => {
    if (!window.confirm(`Remove ${device.name}? It will no longer be able to open the school's records.`)) return;
    try {
      await apiClient.delete(`/offline/server/devices/${device.id}/`);
      await load();
    } catch {
      setError("That computer could not be removed.");
    }
  };

  return (
    <Card className="border-none shadow-xl">
      <CardHeader>
        <CardTitle className="flex items-center gap-2"><Network className="h-5 w-5" aria-hidden /> School network</CardTitle>
        <CardDescription>
          Let other computers in the school (the bursar, the secretary, the staff room) use the records kept on this computer. No internet is needed.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        {status && !status.listening_on_network ? (
          <p className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
            Sharing is off. Open the <b>School</b> menu at the top of the window and choose <b>School network…</b> to turn it on.
          </p>
        ) : null}
        {status && status.addresses.length > 0 ? (
          <div className="text-sm">
            <p className="font-medium">Address of this computer</p>
            <ul className="mt-1 space-y-1 font-mono text-xs">
              {status.addresses.map((address) => <li key={address}>{address}</li>)}
            </ul>
          </div>
        ) : null}

        <div className="space-y-2">
          <Button onClick={makeCode} disabled={busy} className="rounded-xl font-bold">Add a computer</Button>
          {code ? (
            <div className="rounded-xl border bg-muted/40 p-4">
              <p className="text-sm text-muted-foreground">On the other computer, install EduIgnite, choose “Join my school’s computer”, then type the address above and this code. It works once.</p>
              <p className="mt-2 font-mono text-2xl font-black tracking-widest">{code.code}</p>
              <p className="text-xs text-muted-foreground">{`Valid until ${when(code.expires_at)}`}</p>
            </div>
          ) : null}
        </div>

        <div>
          <p className="text-sm font-medium">Connected computers</p>
          {devices.length === 0 ? (
            <p className="mt-1 text-sm text-muted-foreground">None yet.</p>
          ) : (
            <ul className="mt-2 divide-y rounded-xl border">
              {devices.map((device) => (
                <li key={device.id} className="flex items-center justify-between gap-3 p-3 text-sm">
                  <span className="flex min-w-0 items-center gap-2">
                    <Laptop className="h-4 w-4 shrink-0" aria-hidden />
                    <span className="min-w-0">
                      <span className="block truncate font-medium">{device.name || "Computer"}</span>
                      <span className="block text-xs text-muted-foreground">{`Last used ${when(device.last_seen)}`}</span>
                    </span>
                  </span>
                  <Button variant="ghost" size="icon" aria-label={`Remove ${device.name}`} onClick={() => remove(device)}>
                    <Trash2 className="h-4 w-4" aria-hidden />
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </div>
        {error ? <p className="text-sm font-medium text-destructive" role="alert">{error}</p> : null}
      </CardContent>
    </Card>
  );
}
