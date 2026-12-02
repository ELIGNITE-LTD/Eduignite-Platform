"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { CheckCircle2, Loader2, Sparkles } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { LanguageSwitcher } from "@/components/layout/language-switcher";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/lib/auth-context";
import { getApiErrorMessage } from "@/lib/api/errors";
import { ordersService } from "@/lib/api/services/orders.service";
import { resolvePlatformLogoUrl } from "@/lib/platform-brand";

const regions = [
  "Adamawa",
  "Centre",
  "East",
  "Far North",
  "Littoral",
  "North",
  "North West",
  "West",
  "South",
  "South West",
];

type RequestForm = {
  full_name: string;
  occupation: string;
  school_name: string;
  whatsapp_number: string;
  email: string;
  region: string;
  division: string;
  sub_division: string;
  message: string;
  principal_name: string;
  education_category: string;
  school_type: string;
  subsystem: string;
  ownership: string;
  school_phone: string;
  address: string;
  website: string;
  registration_number: string;
  year_founded: string;
  student_count: string;
  teacher_count: string;
  campuses: string;
  classes_offered: string;
  current_system: string;
  fee_collection: string;
  internet_access: string;
  preferred_language: string;
  preferred_start: string;
};

const MODULES = [
  "Student records & admissions",
  "Attendance",
  "Marks, report cards & transcripts",
  "Fees, receipts & payments",
  "Timetable",
  "Parent communication & announcements",
  "Library",
  "Staff & payroll",
  "Online / live classes",
  "Works fully offline (no internet)",
];

const ownerships = [
  ["private", "Private"],
  ["public", "Public / Government"],
  ["mission", "Mission / Confessional"],
  ["community", "Community"],
];

const initialForm: RequestForm = {
  full_name: "",
  occupation: "",
  school_name: "",
  whatsapp_number: "",
  email: "",
  region: "",
  division: "",
  sub_division: "",
  message: "",
  principal_name: "",
  education_category: "",
  school_type: "general",
  subsystem: "",
  ownership: "",
  school_phone: "",
  address: "",
  website: "",
  registration_number: "",
  year_founded: "",
  student_count: "",
  teacher_count: "",
  campuses: "1",
  classes_offered: "",
  current_system: "",
  fee_collection: "",
  internet_access: "",
  preferred_language: "",
  preferred_start: "",
};

export default function SchoolAccountRequestPage() {
  const { platformSettings } = useAuth();
  const { toast } = useToast();
  const [form, setForm] = useState<RequestForm>(initialForm);
  const [source, setSource] = useState("direct");
  // The code of whoever sent this school here, if they arrived by an
  // invitation link. Kept as its own field rather than buried in the
  // message, so the introduction can actually be counted.
  const [referralCode, setReferralCode] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [consent, setConsent] = useState(false);
  const [modules, setModules] = useState<string[]>([]);
  const toggleModule = (name: string) =>
    setModules((prev) => (prev.includes(name) ? prev.filter((m) => m !== name) : [...prev, name]));
  const platformLogo = resolvePlatformLogoUrl(platformSettings.logo);
  const platformName = platformSettings.name || "EduIgnite";

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    // Prefer the code on this link; otherwise fall back to a partner referral
    // code captured from an earlier /?ref= visit (stored by ReferralCapture).
    let ref = (params.get("ref") || "").trim().toUpperCase();
    if (!ref) {
      try { ref = (localStorage.getItem("eduignite_ref") || "").trim().toUpperCase(); } catch { /* ignore */ }
    }
    setReferralCode(ref);
    // An invitation link is its own source, so the two agree without the
    // sender having to add anything to the link themselves.
    setSource(params.get("source") || (ref ? "referral" : "direct"));
  }, []);

  const message = useMemo(() => {
    const note = form.message.trim();
    const sourceLine = `Request source: ${source}.`;
    return note ? `${note}\n\n${sourceLine}` : sourceLine;
  }, [form.message, source]);

  const updateForm = (key: keyof RequestForm, value: string) => {
    setForm((previous) => ({ ...previous, [key]: value }));
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setIsSubmitting(true);
    try {
      const num = (v: string) => (v.trim() === "" ? null : Number(v));
      await ordersService.createOrder({
        ...form,
        year_founded: num(form.year_founded),
        student_count: num(form.student_count),
        teacher_count: num(form.teacher_count),
        campuses: num(form.campuses),
        modules_interest: modules,
        message,
        referral_code: referralCode,
      });
      setSubmitted(true);
      setForm(initialForm);
      setModules([]);
      setConsent(false);
      toast({
        title: "Request submitted",
        description: "The EduIgnite founder office will review your school request and contact you.",
      });
    } catch (error) {
      toast({
        variant: "destructive",
        title: "Submission failed",
        description: getApiErrorMessage(error, "We could not submit the request right now."),
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <main className="min-h-screen bg-background text-foreground">
      <header className="border-b bg-white">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-4 px-4 py-4 sm:px-6">
          <Link href="/" className="flex min-w-0 items-center gap-3">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary p-2 shadow-sm">
              <img src={platformLogo} alt={`${platformName} logo`} className="h-full w-full object-contain" />
            </span>
            <span className="min-w-0">
              <span className="block truncate text-lg font-black text-primary">{platformName}</span>
              <span className="block text-[10px] font-black uppercase tracking-[0.22em] text-muted-foreground">
                School account request
              </span>
            </span>
          </Link>
          <LanguageSwitcher />
        </div>
      </header>

      <section className="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6 sm:py-14">
        <div className="mb-8 text-center">
          <h1 className="text-3xl font-black tracking-tight text-primary sm:text-4xl">Request a school account</h1>
          <p className="mx-auto mt-3 max-w-xl text-sm leading-7 text-muted-foreground">
            Fill this form with your official school information. The request goes directly to the EduIgnite
            founder office, which will review it and contact you.
          </p>
        </div>

        <Card className="border-none shadow-xl">
          <CardHeader>
            <CardTitle>School details</CardTitle>
            <CardDescription>Use official information so the founder office can verify and contact you quickly.</CardDescription>
          </CardHeader>
          <CardContent>
            {submitted ? (
              <div className="mb-5 rounded-2xl border border-green-200 bg-green-50 p-5 text-green-800">
                <div className="flex items-center gap-3 font-black">
                  <CheckCircle2 className="h-5 w-5" />
                  Request received
                </div>
                <p className="mt-2 text-sm leading-7">
                  Thank you. The EduIgnite founder office will review the request and contact the school representative.
                </p>
              </div>
            ) : null}

            <form onSubmit={handleSubmit} className="grid gap-5 md:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="full-name">Representative full name</Label>
                <Input id="full-name" required value={form.full_name} onChange={(event) => updateForm("full_name", event.target.value)} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="occupation">Role / occupation</Label>
                <Select value={form.occupation} onValueChange={(value) => updateForm("occupation", value)}>
                  <SelectTrigger id="occupation"><SelectValue placeholder="Choose your role" /></SelectTrigger>
                  <SelectContent>
                    {["Proprietor", "Principal", "Vice Principal", "School Administrator", "ICT Coordinator", "Bursar", "Teacher", "Other"].map((role) => (
                      <SelectItem key={role} value={role}>{role}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2 md:col-span-2">
                <Label htmlFor="school-name">School name</Label>
                <Input id="school-name" required value={form.school_name} onChange={(event) => updateForm("school_name", event.target.value)} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="email">Official email</Label>
                <Input id="email" required type="email" value={form.email} onChange={(event) => updateForm("email", event.target.value)} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="whatsapp">WhatsApp number</Label>
                <Input id="whatsapp" required value={form.whatsapp_number} onChange={(event) => updateForm("whatsapp_number", event.target.value)} placeholder="+237..." />
              </div>
              <div className="space-y-2">
                <Label htmlFor="region">Region</Label>
                <Select value={form.region} onValueChange={(value) => updateForm("region", value)}>
                  <SelectTrigger id="region"><SelectValue placeholder="Choose region" /></SelectTrigger>
                  <SelectContent>
                    {regions.map((region) => <SelectItem key={region} value={region}>{region}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="division">Division</Label>
                <Input id="division" required value={form.division} onChange={(event) => updateForm("division", event.target.value)} />
              </div>
              <div className="space-y-2 md:col-span-2">
                <Label htmlFor="sub-division">Sub-division / town</Label>
                <Input id="sub-division" required value={form.sub_division} onChange={(event) => updateForm("sub_division", event.target.value)} />
              </div>
              <div className="space-y-2 md:col-span-2">
                <Label htmlFor="address">School address / landmark</Label>
                <Input id="address" required value={form.address} onChange={(event) => updateForm("address", event.target.value)} placeholder="Quarter, street or landmark near the school" />
              </div>

              <div className="md:col-span-2 mt-2 border-t pt-4">
                <h3 className="text-sm font-black uppercase tracking-wider text-primary">About the school</h3>
              </div>
              <div className="space-y-2">
                <Label htmlFor="principal-name">Principal / head of school</Label>
                <Input id="principal-name" required value={form.principal_name} onChange={(event) => updateForm("principal_name", event.target.value)} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="school-phone">School phone (if different)</Label>
                <Input id="school-phone" value={form.school_phone} onChange={(event) => updateForm("school_phone", event.target.value)} placeholder="+237..." />
              </div>
              <div className="space-y-2">
                <Label htmlFor="education-category">Education level</Label>
                <Select value={form.education_category} onValueChange={(value) => updateForm("education_category", value)}>
                  <SelectTrigger id="education-category"><SelectValue placeholder="Choose level" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="basic">Nursery / Primary (Basic education)</SelectItem>
                    <SelectItem value="secondary">Secondary (Collège / Lycée)</SelectItem>
                    <SelectItem value="higher">University / Higher education</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="subsystem">Subsystem / language of teaching</Label>
                <Select value={form.subsystem} onValueChange={(value) => updateForm("subsystem", value)}>
                  <SelectTrigger id="subsystem"><SelectValue placeholder="Choose subsystem" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="anglophone">Anglophone (English)</SelectItem>
                    <SelectItem value="francophone">Francophone (Français)</SelectItem>
                    <SelectItem value="bilingual">Bilingual (both)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              {form.education_category === "secondary" ? (
                <div className="space-y-2">
                  <Label htmlFor="school-type">Secondary track</Label>
                  <Select value={form.school_type} onValueChange={(value) => updateForm("school_type", value)}>
                    <SelectTrigger id="school-type"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="general">General education</SelectItem>
                      <SelectItem value="technical">Technical &amp; vocational</SelectItem>
                      <SelectItem value="mixed">General + Technical</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              ) : null}
              <div className="space-y-2">
                <Label htmlFor="ownership">Ownership</Label>
                <Select value={form.ownership} onValueChange={(value) => updateForm("ownership", value)}>
                  <SelectTrigger id="ownership"><SelectValue placeholder="Choose ownership" /></SelectTrigger>
                  <SelectContent>
                    {ownerships.map(([value, label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="registration-number">Official authorisation / registration number</Label>
                <Input id="registration-number" value={form.registration_number} onChange={(event) => updateForm("registration_number", event.target.value)} placeholder="Ministry arrêté / authorisation no. (if any)" />
              </div>
              <div className="space-y-2">
                <Label htmlFor="year-founded">Year founded</Label>
                <Input id="year-founded" type="number" min={1800} max={2100} value={form.year_founded} onChange={(event) => updateForm("year_founded", event.target.value)} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="website">Website / Facebook page (optional)</Label>
                <Input id="website" value={form.website} onChange={(event) => updateForm("website", event.target.value)} />
              </div>
              <div className="space-y-2 md:col-span-2">
                <Label htmlFor="classes-offered">Classes offered</Label>
                <Input id="classes-offered" required value={form.classes_offered} onChange={(event) => updateForm("classes_offered", event.target.value)} placeholder="Example: Form 1 to Upper Sixth  |  6ème à Terminale  |  Nursery 1 to Class 6" />
              </div>

              <div className="md:col-span-2 mt-2 border-t pt-4">
                <h3 className="text-sm font-black uppercase tracking-wider text-primary">Size and how you work today</h3>
              </div>
              <div className="space-y-2">
                <Label htmlFor="student-count">Number of students</Label>
                <Input id="student-count" required type="number" min={1} value={form.student_count} onChange={(event) => updateForm("student_count", event.target.value)} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="teacher-count">Number of teachers / staff</Label>
                <Input id="teacher-count" required type="number" min={1} value={form.teacher_count} onChange={(event) => updateForm("teacher_count", event.target.value)} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="campuses">Number of campuses</Label>
                <Input id="campuses" type="number" min={1} value={form.campuses} onChange={(event) => updateForm("campuses", event.target.value)} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="internet-access">Internet at the school</Label>
                <Select value={form.internet_access} onValueChange={(value) => updateForm("internet_access", value)}>
                  <SelectTrigger id="internet-access"><SelectValue placeholder="Choose" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="good">Reliable most of the time</SelectItem>
                    <SelectItem value="unstable">Unstable / often down</SelectItem>
                    <SelectItem value="none">No internet</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="current-system">How do you manage records today?</Label>
                <Input id="current-system" value={form.current_system} onChange={(event) => updateForm("current_system", event.target.value)} placeholder="Paper registers, Excel, another software..." />
              </div>
              <div className="space-y-2">
                <Label htmlFor="fee-collection">How are fees collected today?</Label>
                <Input id="fee-collection" value={form.fee_collection} onChange={(event) => updateForm("fee_collection", event.target.value)} placeholder="Cash at the bursar, bank, Mobile Money..." />
              </div>
              <fieldset className="md:col-span-2 space-y-3">
                <legend className="text-sm font-medium">What do you want EduIgnite to do for the school?</legend>
                <div className="grid gap-2 sm:grid-cols-2">
                  {MODULES.map((name) => (
                    <label key={name} className="flex items-center gap-2 rounded-xl border p-3 text-sm">
                      <input type="checkbox" className="h-4 w-4 accent-[#264D73]" checked={modules.includes(name)} onChange={() => toggleModule(name)} />
                      {name}
                    </label>
                  ))}
                </div>
              </fieldset>
              <div className="space-y-2">
                <Label htmlFor="preferred-language">Language for our emails and onboarding</Label>
                <Select value={form.preferred_language} onValueChange={(value) => updateForm("preferred_language", value)}>
                  <SelectTrigger id="preferred-language"><SelectValue placeholder="Choose" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="en">English</SelectItem>
                    <SelectItem value="fr">Français</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="preferred-start">When do you want to start?</Label>
                <Select value={form.preferred_start} onValueChange={(value) => updateForm("preferred_start", value)}>
                  <SelectTrigger id="preferred-start"><SelectValue placeholder="Choose" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="now">As soon as possible</SelectItem>
                    <SelectItem value="this_term">This term</SelectItem>
                    <SelectItem value="next_term">Next term</SelectItem>
                    <SelectItem value="next_year">Next school year</SelectItem>
                    <SelectItem value="exploring">Just exploring</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2 md:col-span-2">
                <Label htmlFor="message">What should we know before contacting you? (optional)</Label>
                <Textarea id="message" value={form.message} onChange={(event) => updateForm("message", event.target.value)} placeholder="Example: We are a bilingual secondary school and want to digitize fees, report cards and parent follow-up." />
              </div>
              <label htmlFor="request-consent" className="flex items-start gap-3 text-sm leading-relaxed text-muted-foreground md:col-span-2">
                <input
                  id="request-consent"
                  type="checkbox"
                  checked={consent}
                  onChange={(event) => setConsent(event.target.checked)}
                  required
                  className="mt-1 h-4 w-4 shrink-0 accent-[#264D73]"
                />
                <span>
                  I agree that EduIgnite may use these details to review this request and contact me about it, as
                  described in the{" "}
                  <Link href="/privacy" target="_blank" className="font-bold text-primary underline">
                    Privacy Policy
                  </Link>
                  , and I have read the{" "}
                  <Link href="/terms" target="_blank" className="font-bold text-primary underline">
                    Terms of Use
                  </Link>
                  .
                </span>
              </label>
              <Button disabled={isSubmitting || !form.occupation || !form.region || !form.education_category || !form.subsystem || !form.preferred_language || !consent} className="h-12 rounded-xl font-black md:col-span-2">
                {isSubmitting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden /> : <Sparkles className="mr-2 h-4 w-4" aria-hidden />}
                Submit school request
              </Button>
            </form>
          </CardContent>
        </Card>

        <p className="mt-6 text-center text-sm text-muted-foreground">
          Already have an account?{" "}
          <Link href="/login" className="font-bold text-primary hover:underline">
            Sign in
          </Link>
        </p>
      </section>
    </main>
  );
}
