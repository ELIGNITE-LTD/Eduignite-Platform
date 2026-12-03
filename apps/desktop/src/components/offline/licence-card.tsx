/**
 * Settings card for the licence of the offline edition: shows the status, makes the activation QR code, and takes the signed
 * certificate back, either by scanning the Companion app's QR with the webcam or by pasting its text. The school computer never
 * needs the internet: the phone running the Companion app does the online step.
 */
"use client";

import jsQR from "jsqr";
import { KeyRound, QrCode, ScanLine } from "lucide-react";
import QRCode from "qrcode";
import { useCallback, useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { apiClient } from "@/lib/api/client";

type Gate = { status: "active" | "grace" | "expired"; readOnly: boolean; message: string; plan: string | null; expiresAt: string | null; daysRemaining: number | null };
type Purpose = "activation" | "renewal" | "device_replacement";

function fail(err: unknown, fallback: string): string {
  const detail = (err as { response?: { data?: { detail?: unknown } } })?.response?.data?.detail;
  return typeof detail === "string" && detail ? detail : fallback;
}

export function LicenceCard() {
  const [gate, setGate] = useState<Gate | null>(null);
  const [deviceId, setDeviceId] = useState("");
  const [purpose, setPurpose] = useState<Purpose>("activation");
  const [previous, setPrevious] = useState("");
  const [qr, setQr] = useState("");
  const [pasted, setPasted] = useState("");
  const [scanning, setScanning] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const frameRef = useRef<number | null>(null);

  const load = useCallback(async () => {
    try {
      const [s, d] = await Promise.all([apiClient.get<Gate>("/offline/licence/status/"), apiClient.get<{ device_id: string }>("/offline/licence/device/")]);
      setGate(s.data);
      setDeviceId(d.data.device_id);
    } catch {
      setError("The licence could not be loaded.");
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const stopScanning = useCallback(() => {
    if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
    frameRef.current = null;
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setScanning(false);
  }, []);
  useEffect(() => stopScanning, [stopScanning]);

  const makeChallenge = async () => {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const { data } = await apiClient.post("/offline/licence/challenge/", { purpose, previous_device_id: purpose === "device_replacement" ? previous.trim() : undefined });
      setQr(await QRCode.toDataURL(JSON.stringify(data), { errorCorrectionLevel: "M", width: 320 }));
    } catch (err) {
      setError(fail(err, "The activation code could not be made."));
    } finally {
      setBusy(false);
    }
  };

  const install = useCallback(
    async (text: string) => {
      setBusy(true);
      setError("");
      try {
        const parsed = JSON.parse(text);
        const { data } = await apiClient.post<Gate>("/offline/licence/activate/", { certificate: parsed.certificate ?? parsed });
        setGate(data);
        setQr("");
        setPasted("");
        setNotice("Licence installed. Thank you.");
      } catch (err) {
        setError(err instanceof SyntaxError ? "That is not a certificate from the Companion app." : fail(err, "The certificate was not accepted."));
      } finally {
        setBusy(false);
      }
    },
    [],
  );

  const startScanning = async () => {
    setError("");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setScanning(true);
      const canvas = document.createElement("canvas");
      const tick = () => {
        const video = videoRef.current;
        const ctx = canvas.getContext("2d");
        if (video && ctx && video.readyState === video.HAVE_ENOUGH_DATA) {
          canvas.width = video.videoWidth;
          canvas.height = video.videoHeight;
          ctx.drawImage(video, 0, 0);
          const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
          const code = jsQR(image.data, image.width, image.height);
          if (code?.data) {
            stopScanning();
            void install(code.data);
            return;
          }
        }
        frameRef.current = requestAnimationFrame(tick);
      };
      frameRef.current = requestAnimationFrame(tick);
    } catch {
      setError("The camera could not be opened. You can paste the certificate text instead.");
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <KeyRound className="h-5 w-5" /> Licence
        </CardTitle>
        <CardDescription>The first year is free. To renew or move to another computer, show the code below to the EduIgnite Companion app on a phone.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {gate ? (
          <div className="rounded-lg border p-3 text-sm">
            <div className="font-semibold">
              {gate.status === "active" ? "Active" : gate.status === "grace" ? "Grace period" : "Read-only"}
              {gate.plan ? ` · ${gate.plan.replace(/_/g, " ")}` : ""}
            </div>
            <div className="text-muted-foreground">{gate.message}</div>
            {gate.expiresAt ? <div className="text-muted-foreground">Until {new Date(gate.expiresAt).toLocaleDateString()}{gate.daysRemaining !== null ? ` (${gate.daysRemaining} days)` : ""}</div> : null}
            <div className="mt-1 text-xs text-muted-foreground">This computer: {deviceId}</div>
          </div>
        ) : null}
        <div className="flex flex-wrap items-end gap-2">
          <label className="text-sm">
            What for
            <select className="mt-1 block rounded-md border bg-background p-2" value={purpose} onChange={(e) => setPurpose(e.target.value as Purpose)}>
              <option value="activation">Activate</option>
              <option value="renewal">Renew</option>
              <option value="device_replacement">Replace a computer</option>
            </select>
          </label>
          {purpose === "device_replacement" ? (
            <label className="text-sm">
              Old computer ID
              <input className="mt-1 block rounded-md border bg-background p-2" placeholder="HW-XXXX-XXXX" value={previous} onChange={(e) => setPrevious(e.target.value)} />
            </label>
          ) : null}
          <Button onClick={makeChallenge} disabled={busy}>
            <QrCode className="mr-2 h-4 w-4" /> Show the code
          </Button>
        </div>
        {qr ? (
          <div className="space-y-2">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={qr} alt="Activation code" width={240} height={240} className="rounded-lg border bg-white p-2" />
            <p className="text-sm text-muted-foreground">Open the Companion app, scan this code (it stays valid for 5 minutes), then bring the certificate it shows back here.</p>
            <div className="flex flex-wrap gap-2">
              {scanning ? (
                <Button variant="outline" onClick={stopScanning}>Stop the camera</Button>
              ) : (
                <Button variant="outline" onClick={startScanning} disabled={busy}>
                  <ScanLine className="mr-2 h-4 w-4" /> Scan the certificate
                </Button>
              )}
            </div>
            <video ref={videoRef} className={scanning ? "w-64 rounded-lg border" : "hidden"} muted playsInline />
            <textarea className="w-full rounded-md border bg-background p-2 text-xs" rows={3} placeholder="Or paste the certificate text here" value={pasted} onChange={(e) => setPasted(e.target.value)} />
            <Button onClick={() => void install(pasted)} disabled={busy || !pasted.trim()}>Install the certificate</Button>
          </div>
        ) : null}
        {notice ? <p className="text-sm text-green-700">{notice}</p> : null}
        {error ? <p className="text-sm text-red-600">{error}</p> : null}
      </CardContent>
    </Card>
  );
}
