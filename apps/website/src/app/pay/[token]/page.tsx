"use client";

/**
 * Public pay page: /pay/<token>. No login. Shows who the payment is for, the
 * school and the amount, and starts a mobile money prompt on the payer's phone.
 * Shows nothing beyond the pupil's name, class, school and amounts.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { useParams } from "next/navigation";
import { AlertTriangle, CheckCircle2, Loader2, ShieldCheck, Smartphone, XCircle } from "lucide-react";

import {
  checkAmount,
  detectOperator,
  formatXaf,
  normalizeCameroonPhone,
  pickLanguage,
  type PayLang,
} from "@/lib/pay-link";
import { payLinkApi, type PayLinkInfo, type PayStatus } from "@/lib/pay-link-api";

const T = {
  en: {
    brand: "EduIgnite",
    secure: "Secure payment by mobile money",
    loading: "Loading...",
    for: "School fees for",
    class: "Class",
    due: "Amount due",
    breakdown: "What is owed",
    nothing: "Nothing to pay",
    nothingText: "All fees are paid for now. Thank you!",
    amount: "Amount to pay (XAF)",
    amountHelp: (min: number) => `You can pay in parts. Smallest payment: ${min} XAF.`,
    payAll: "Pay everything",
    phone: "Mobile money number",
    phoneHelp: "MTN MoMo or Orange Money, e.g. 677 12 34 56",
    name: "Your name (optional)",
    pay: (a: string) => `Pay ${a} with mobile money`,
    paying: "Starting...",
    errPhone: "Enter a valid Cameroon number, e.g. 677 12 34 56.",
    errEmpty: "Enter the amount you want to pay.",
    errInvalid: "Enter a whole number of francs.",
    errSmall: (n: number) => `The smallest payment is ${n} XAF.`,
    errLarge: (n: number) => `You cannot pay more than ${n} XAF.`,
    waitTitle: "Approve the payment on your phone",
    waitText: "A prompt was sent to your phone. Enter your PIN to approve. This page updates by itself.",
    waitLong: "Still waiting. If you approved, it can take a minute. You can close this page: the school will see the payment.",
    okTitle: "Payment received",
    okText: "Thank you. The school has been notified.",
    receipt: "Receipt",
    viewReceipt: "Check the receipt",
    failTitle: "Payment not completed",
    tryAgain: "Try again",
    unavailable: "This payment link is not available",
    unavailableText: "It may have expired or been replaced. Please ask the school for a new link.",
    netTitle: "Connection problem",
    netText: "We could not reach the payment service. Check your connection and try again.",
    retry: "Retry",
    busy: "A payment is already waiting for approval on a phone. Approve it, or wait a few minutes and try again.",
    throttled: "Too many attempts. Please wait a minute and try again.",
    generic: "The payment could not be started. Please check the number and try again.",
    expires: "Link valid until",
    privacy: "Only the name, class, school and amounts are shown here.",
  },
  fr: {
    brand: "EduIgnite",
    secure: "Paiement securise par mobile money",
    loading: "Chargement...",
    for: "Frais scolaires de",
    class: "Classe",
    due: "Montant du",
    breakdown: "Detail",
    nothing: "Rien a payer",
    nothingText: "Tous les frais sont payes pour le moment. Merci !",
    amount: "Montant a payer (XAF)",
    amountHelp: (min: number) => `Vous pouvez payer en plusieurs fois. Paiement minimum : ${min} XAF.`,
    payAll: "Tout payer",
    phone: "Numero mobile money",
    phoneHelp: "MTN MoMo ou Orange Money, ex. 677 12 34 56",
    name: "Votre nom (facultatif)",
    pay: (a: string) => `Payer ${a} par mobile money`,
    paying: "Demarrage...",
    errPhone: "Entrez un numero camerounais valide, ex. 677 12 34 56.",
    errEmpty: "Entrez le montant que vous voulez payer.",
    errInvalid: "Entrez un nombre entier de francs.",
    errSmall: (n: number) => `Le paiement minimum est de ${n} XAF.`,
    errLarge: (n: number) => `Vous ne pouvez pas payer plus de ${n} XAF.`,
    waitTitle: "Validez le paiement sur votre telephone",
    waitText: "Une demande a ete envoyee a votre telephone. Entrez votre code PIN pour valider. Cette page se met a jour toute seule.",
    waitLong: "Toujours en attente. Si vous avez valide, cela peut prendre une minute. Vous pouvez fermer cette page : l'ecole verra le paiement.",
    okTitle: "Paiement recu",
    okText: "Merci. L'ecole a ete informee.",
    receipt: "Recu",
    viewReceipt: "Verifier le recu",
    failTitle: "Paiement non abouti",
    tryAgain: "Reessayer",
    unavailable: "Ce lien de paiement n'est pas disponible",
    unavailableText: "Il a peut-etre expire ou ete remplace. Demandez un nouveau lien a l'ecole.",
    netTitle: "Probleme de connexion",
    netText: "Impossible de joindre le service de paiement. Verifiez votre connexion et reessayez.",
    retry: "Reessayer",
    busy: "Un paiement attend deja une validation sur un telephone. Validez-le, ou patientez quelques minutes.",
    throttled: "Trop de tentatives. Patientez une minute puis reessayez.",
    generic: "Le paiement n'a pas pu demarrer. Verifiez le numero et reessayez.",
    expires: "Lien valable jusqu'au",
    privacy: "Seuls le nom, la classe, l'ecole et les montants sont affiches ici.",
  },
} as const;

type View =
  | { kind: "loading" }
  | { kind: "gone" }
  | { kind: "network" }
  | { kind: "form"; info: PayLinkInfo }
  | { kind: "waiting"; info: PayLinkInfo; transaction: string; started: number }
  | { kind: "done"; info: PayLinkInfo; status: PayStatus }
  | { kind: "failed"; info: PayLinkInfo; reason: string };

export default function PayPage() {
  const params = useParams<{ token: string }>();
  const token = decodeURIComponent(String(params.token || ""));
  const [lang, setLang] = useState<PayLang>("en");
  const [langChosen, setLangChosen] = useState(false);
  const [view, setView] = useState<View>({ kind: "loading" });
  const t = T[lang];

  const load = useCallback(async () => {
    setView({ kind: "loading" });
    const res = await payLinkApi.get(token);
    if (res.kind === "network") return setView({ kind: "network" });
    if (res.kind === "error") return setView({ kind: res.status === 429 ? "network" : "gone" });
    setView({ kind: "form", info: res.data });
  }, [token]);

  useEffect(() => {
    void load();
  }, [load]);

  // Language: the browser's, until the payer picks one.
  const hint = view.kind === "form" || view.kind === "waiting" || view.kind === "done" || view.kind === "failed" ? view.info.language_hint : null;
  useEffect(() => {
    if (langChosen) return;
    setLang(pickLanguage(typeof navigator !== "undefined" ? navigator.language : "", hint));
  }, [hint, langChosen]);

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-6 sm:py-10">
      <div className="mx-auto flex max-w-md flex-col gap-4">
        <header className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary text-white shadow">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <p className="text-base font-black leading-none text-primary">{t.brand}</p>
              <p className="text-[11px] text-muted-foreground">{t.secure}</p>
            </div>
          </div>
          <div className="flex overflow-hidden rounded-full border bg-white text-xs font-bold" role="group" aria-label="Language">
            {(["en", "fr"] as const).map((code) => (
              <button
                key={code}
                type="button"
                aria-pressed={lang === code}
                onClick={() => {
                  setLang(code);
                  setLangChosen(true);
                }}
                className={`px-3 py-1.5 ${lang === code ? "bg-primary text-white" : "text-primary"}`}
              >
                {code.toUpperCase()}
              </button>
            ))}
          </div>
        </header>

        <section className="rounded-2xl bg-white p-5 shadow-lg" aria-live="polite">
          {view.kind === "loading" ? (
            <div className="flex h-40 flex-col items-center justify-center gap-3 text-muted-foreground">
              <Loader2 className="h-7 w-7 animate-spin text-primary" />
              <p className="text-sm font-semibold">{t.loading}</p>
            </div>
          ) : view.kind === "gone" ? (
            <Notice tone="amber" icon={AlertTriangle} title={t.unavailable} text={t.unavailableText} />
          ) : view.kind === "network" ? (
            <Notice tone="slate" icon={AlertTriangle} title={t.netTitle} text={t.netText} action={t.retry} onAction={load} />
          ) : (
            <Body view={view} setView={setView} token={token} lang={lang} onReload={load} />
          )}
        </section>

        <p className="text-center text-[11px] text-muted-foreground">{t.privacy}</p>
      </div>
    </main>
  );
}

function Notice({
  tone,
  icon: Icon,
  title,
  text,
  action,
  onAction,
}: {
  tone: "amber" | "slate" | "green" | "red";
  icon: typeof AlertTriangle;
  title: string;
  text?: string;
  action?: string;
  onAction?: () => void;
}) {
  const tones = {
    amber: "border-amber-200 bg-amber-50 text-amber-900",
    slate: "border-slate-200 bg-slate-50 text-slate-800",
    green: "border-green-200 bg-green-50 text-green-900",
    red: "border-red-200 bg-red-50 text-red-900",
  };
  return (
    <div className="space-y-4">
      <div className={`flex items-start gap-3 rounded-2xl border p-4 ${tones[tone]}`} role="status">
        <Icon className="mt-0.5 h-6 w-6 shrink-0" />
        <div>
          <p className="text-lg font-black">{title}</p>
          {text ? <p className="mt-1 text-sm">{text}</p> : null}
        </div>
      </div>
      {action && onAction ? (
        <button type="button" onClick={onAction} className="h-12 w-full rounded-xl bg-primary text-base font-bold text-white">
          {action}
        </button>
      ) : null}
    </div>
  );
}

function Body({
  view,
  setView,
  token,
  lang,
  onReload,
}: {
  view: Exclude<View, { kind: "loading" | "gone" | "network" }>;
  setView: (v: View) => void;
  token: string;
  lang: PayLang;
  onReload: () => void;
}) {
  const t = T[lang];
  const info = view.info;
  const [phone, setPhone] = useState("");
  const [amount, setAmount] = useState(String(info.amount_due || ""));
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [long, setLong] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Keep the amount in step with a refreshed balance.
  useEffect(() => {
    if (view.kind === "form") setAmount(String(info.amount_due || ""));
  }, [info.amount_due, view.kind]);

  // Poll while waiting for the prompt to be approved.
  const waitingTx = view.kind === "waiting" ? view.transaction : "";
  const started = view.kind === "waiting" ? view.started : 0;
  useEffect(() => {
    if (!waitingTx) return;
    let alive = true;
    const tick = async () => {
      const res = await payLinkApi.status(token, waitingTx);
      if (!alive) return;
      if (res.kind === "ok" && res.data.status === "success") return setView({ kind: "done", info, status: res.data });
      if (res.kind === "ok" && res.data.status === "failed") {
        return setView({ kind: "failed", info, reason: res.data.reason || t.generic });
      }
      const elapsed = Date.now() - started;
      if (elapsed > 90_000) setLong(true);
      // Slow down after the first minute; stop after ten.
      if (elapsed < 600_000) timer.current = setTimeout(tick, elapsed > 60_000 ? 8000 : 4000);
    };
    timer.current = setTimeout(tick, 4000);
    return () => {
      alive = false;
      if (timer.current) clearTimeout(timer.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [waitingTx, token]);

  if (view.kind === "failed") {
    return (
      <div className="space-y-4">
        <Notice tone="red" icon={XCircle} title={t.failTitle} text={view.reason} />
        <button type="button" onClick={onReload} className="h-12 w-full rounded-xl bg-primary text-base font-bold text-white">
          {t.tryAgain}
        </button>
      </div>
    );
  }

  if (view.kind === "done") {
    const receipts = view.status.receipts?.length ? view.status.receipts : view.status.receipt ? [view.status.receipt] : [];
    return (
      <div className="space-y-4">
        <Notice tone="green" icon={CheckCircle2} title={t.okTitle} text={`${formatXaf(view.status.amount, lang)} - ${t.okText}`} />
        {receipts.map((r, i) =>
          r.verify_url ? (
            <a
              key={i}
              href={r.verify_url}
              target="_blank"
              rel="noopener noreferrer"
              className="block rounded-xl border p-3 text-center text-sm font-bold text-primary underline"
            >
              {t.viewReceipt} {r.receipt_number}
            </a>
          ) : null,
        )}
      </div>
    );
  }

  if (view.kind === "waiting") {
    return (
      <div className="space-y-4 text-center">
        <Smartphone className="mx-auto h-12 w-12 text-primary" />
        <h2 className="text-xl font-black text-primary">{t.waitTitle}</h2>
        <p className="text-sm text-muted-foreground">{t.waitText}</p>
        <Loader2 className="mx-auto h-6 w-6 animate-spin text-primary" />
        {long ? <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">{t.waitLong}</p> : null}
      </div>
    );
  }

  const summary = (
    <div className="space-y-3">
      <div>
        <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">{t.for}</p>
        <p className="text-xl font-black text-primary">{info.student_name}</p>
        <p className="text-sm text-muted-foreground">
          {info.school_name}
          {info.class_name ? ` - ${t.class} ${info.class_name}` : ""}
        </p>
      </div>
      {info.school_logo ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={info.school_logo} alt="" className="h-12 w-12 rounded-lg object-contain" referrerPolicy="no-referrer" />
      ) : null}
    </div>
  );

  if (info.amount_due <= 0) {
    return (
      <div className="space-y-5">
        {summary}
        <Notice tone="green" icon={CheckCircle2} title={t.nothing} text={t.nothingText} />
      </div>
    );
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    const local = normalizeCameroonPhone(phone);
    if (!local) return setError(t.errPhone);
    const check = checkAmount(amount, info.amount_due, info.min_amount);
    if (!check.ok) {
      return setError(
        check.reason === "empty"
          ? t.errEmpty
          : check.reason === "invalid"
            ? t.errInvalid
            : check.reason === "too_small"
              ? t.errSmall(check.limit || info.min_amount)
              : t.errLarge(check.limit || info.amount_due),
      );
    }
    setBusy(true);
    const operator = detectOperator(phone) || undefined;
    const res = await payLinkApi.pay(token, { phone: local, amount: check.amount, payer_name: name.trim() || undefined, operator });
    setBusy(false);
    if (res.kind === "ok") return setView({ kind: "waiting", info, transaction: res.data.transaction, started: Date.now() });
    if (res.kind === "network") return setError(t.netText);
    if (res.status === 410 || res.status === 404) return onReload();
    if (res.code === "payment_in_progress") return setError(t.busy);
    if (res.code === "throttled") return setError(t.throttled);
    if (res.code === "nothing_to_pay" || res.code === "amount_exceeds_due") return onReload();
    setError(res.code === "invalid_phone" ? t.errPhone : t.generic);
  }

  const operator = detectOperator(phone);
  return (
    <form onSubmit={submit} className="space-y-5" noValidate>
      {summary}

      <div className="rounded-2xl bg-primary px-4 py-5 text-center text-white">
        <p className="text-xs font-bold uppercase tracking-wider opacity-80">{t.due}</p>
        <p className="mt-1 text-4xl font-black tabular-nums">{formatXaf(info.amount_due, lang, info.currency)}</p>
      </div>

      {info.items.length ? (
        <div>
          <p className="mb-1 text-xs font-bold uppercase tracking-wider text-muted-foreground">{t.breakdown}</p>
          <ul className="divide-y rounded-xl border text-sm">
            {info.items.map((item, i) => (
              <li key={i} className="flex items-center justify-between gap-3 px-3 py-2">
                <span>{item.label}</span>
                <span className="font-bold tabular-nums">{formatXaf(item.due, lang, info.currency)}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <div className="space-y-1">
        <label htmlFor="pay-amount" className="text-sm font-bold text-primary">{t.amount}</label>
        <input
          id="pay-amount"
          inputMode="numeric"
          autoComplete="off"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          className="h-12 w-full rounded-xl border px-3 text-lg font-bold tabular-nums"
        />
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs text-muted-foreground">{t.amountHelp(Math.min(info.min_amount, info.amount_due))}</p>
          <button type="button" className="shrink-0 text-xs font-bold text-primary underline" onClick={() => setAmount(String(info.amount_due))}>
            {t.payAll}
          </button>
        </div>
      </div>

      <div className="space-y-1">
        <label htmlFor="pay-phone" className="text-sm font-bold text-primary">{t.phone}</label>
        <input
          id="pay-phone"
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          placeholder="6XX XX XX XX"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          className="h-12 w-full rounded-xl border px-3 text-lg"
        />
        <p className="text-xs text-muted-foreground">
          {t.phoneHelp}
          {operator ? ` (${operator === "mtn" ? "MTN MoMo" : "Orange Money"})` : ""}
        </p>
      </div>

      <div className="space-y-1">
        <label htmlFor="pay-name" className="text-sm font-bold text-primary">{t.name}</label>
        <input
          id="pay-name"
          autoComplete="name"
          maxLength={80}
          value={name}
          onChange={(e) => setName(e.target.value)}
          className="h-12 w-full rounded-xl border px-3"
        />
      </div>

      {error ? (
        <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm font-semibold text-red-800">{error}</p>
      ) : null}

      <button
        type="submit"
        disabled={busy}
        className="flex h-14 w-full items-center justify-center gap-2 rounded-xl bg-secondary text-base font-black text-white shadow disabled:opacity-60"
      >
        {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : <Smartphone className="h-5 w-5" />}
        {busy ? t.paying : t.pay(formatXaf(Number(amount.replace(/\D/g, "")) || info.amount_due, lang, info.currency))}
      </button>

      <p className="text-center text-[11px] text-muted-foreground">
        {t.expires} {new Date(info.expires_at).toLocaleDateString(lang === "fr" ? "fr-FR" : "en-GB")}
      </p>
    </form>
  );
}
