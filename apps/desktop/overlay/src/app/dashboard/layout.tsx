
"use client";

import { ExecutiveNotAssigned } from "@/components/executive/not-assigned";
import { canOpenExecutiveRoute, isLimitedExecutive } from "@/lib/executive-modules";
import { useAuth, type UserRole } from "@/lib/auth-context";
import { HigherRouteGuard } from "@/components/higher/higher-route-guard";
import { useRouter, usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { DashboardSidebar } from "@/components/layout/dashboard-sidebar";
import { TeacherTwinBanner } from "@/components/layout/teacher-twin-banner";
import { MaintenanceBanner } from "@/components/layout/maintenance-banner";
import { LanguageSwitcher } from "@/components/layout/language-switcher";
import { AccountMenu } from "@/components/layout/account-menu";
import { Menu, Loader2, Info, Lock, Wallet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTrigger, SheetTitle } from "@/components/ui/sheet";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import Link from "next/link";
import { resolveMediaUrl } from "@/lib/media";
import { resolvePlatformLogoUrl } from "@/lib/platform-brand";
import { getLicenseAccessState } from "@/lib/license";
import { useI18n } from "@/lib/i18n-context";
import { ErrorBoundary } from "@/components/error-boundary";
import { FeatureUnavailable } from "@/components/layout/feature-unavailable";
import { TrainingPortalSpotlight } from "@/components/layout/training-portal-spotlight";
import { useRoleLabel } from "@/lib/role-labels";
import { getTutorialLinkForSurface } from "@/lib/tutorial-links";
import { NotificationWatcher } from "@/components/notification-watcher";
import { DocumentStylesLoader } from "@/components/document-styles-loader";
import { HeaderNotifications } from "@/components/header-notifications";
import { SurveyPrompt } from "@/components/surveys/survey-prompt";
import { CreditPromptHost } from "@/components/ai-credits/credit-prompts";
import { CreditPill } from "@/components/ai-credits/credit-summary";
import { useRouteAccess } from "@/lib/hooks/useRegistry";

const EXECUTIVE_ROLES: UserRole[] = ["SUPER_ADMIN", "CEO", "CTO", "COO", "INV", "DESIGNER", "SYSTEM_DEV"];

import { OfflineStatusBar } from "@/components/offline/offline-status";
import { ForcePasswordChange } from "@/components/auth/force-password-change";
import { ProprietorRedirect, isProprietorRoute } from "@/components/proprietor/redirect";

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, user, isLoading, platformSettings } = useAuth();
  const { label: roleName } = useRoleLabel();
  const { t } = useI18n();
  const router = useRouter();
  const pathname = usePathname();
  const { canOpen } = useRouteAccess();

  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

  useEffect(() => {
    if (!isLoading && !isAuthenticated) {
      router.push("/login");
    }
  }, [isAuthenticated, isLoading, router]);

  if (isLoading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-screen bg-background gap-4">
        <Loader2 className="w-12 h-12 animate-spin text-primary opacity-20" />
        <p className="text-primary/40 font-black uppercase text-[10px] tracking-[0.3em] animate-pulse">Syncing Prototype Session</p>
      </div>
    );
  }

  if (!user) return null;

  // After a principal reset, nothing else opens until the user sets their own password.
  if (user.mustChangePassword) return <ForcePasswordChange />;

  // A proprietor has no school: only his own area opens.
  if (user.role === "PROPRIETOR" && !isProprietorRoute(pathname)) return <ProprietorRedirect />;

  const isPlatformExecutive = EXECUTIVE_ROLES.includes(user.role as UserRole);
  const licenseState = getLicenseAccessState(user, platformSettings as any);
  const isSubscriptionPage = pathname === "/dashboard/subscription";
  const schoolLogo = resolveMediaUrl(user?.school?.logo);
  const platformLogo = resolvePlatformLogoUrl(platformSettings.logo);

  if (licenseState.restrictionApplies && !isPlatformExecutive && !isSubscriptionPage) {
    return (
      <div className="flex min-h-dvh flex-col md:flex-row bg-background">
        <aside className="hidden md:flex w-64 shrink-0 h-full">
          <DashboardSidebar />
        </aside>
        <div className="flex-1 flex flex-col items-center justify-center p-4 sm:p-6 md:p-8 bg-accent/10">
          <Card className="max-w-md w-full border-none shadow-2xl rounded-[2rem] overflow-hidden">
            <CardHeader className="bg-primary p-6 sm:p-8 text-white text-center">
              <div className="flex justify-center mb-4">
                <div className="p-4 bg-white/10 rounded-full">
                  <Lock className="w-12 h-12 text-secondary" />
                </div>
              </div>
              <CardTitle className="text-2xl font-black uppercase">Dashboard Locked</CardTitle>
              <CardDescription className="text-white/60">Annual Institutional License Required</CardDescription>
            </CardHeader>
            <CardContent className="p-6 sm:p-8 text-center space-y-6">
              <p className="text-sm text-muted-foreground leading-relaxed">
                Your account dashboard is locked because the founder-configured annual license fee for your role is still unpaid and the payment deadline has passed.
              </p>
              <div className="bg-amber-50 p-4 rounded-xl border border-amber-100 flex gap-3 text-left">
                <Info className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                <p className="text-[11px] text-amber-800 font-medium">
                  Amount due: {licenseState.feeAmount.toLocaleString()} XAF.
                  {licenseState.deadline ? ` Deadline: ${licenseState.deadline.toLocaleDateString()}.` : ""}
                </p>
              </div>
              <Button asChild className="w-full h-14 rounded-2xl shadow-lg font-black uppercase tracking-widest text-xs gap-2">
                <Link href="/dashboard/subscription">
                  <Wallet className="w-5 h-5" /> Activate License Now
                </Link>
              </Button>
            </CardContent>
          </Card>
        </div>
      </div>
    );
  }

  const dashboardTitle = isPlatformExecutive
    ? platformSettings.name || "Platform Board"
    : user?.role === "PROPRIETOR"
      ? "Proprietor"
      : user?.school?.shortName || user?.school?.name || "Institution";

  return (
    <div className="flex min-h-dvh flex-col md:flex-row bg-background">
      <NotificationWatcher />
      <DocumentStylesLoader />
      <aside className="hidden md:flex w-64 shrink-0 h-full">
        <DashboardSidebar />
      </aside>

      <div className="flex-1 flex min-h-dvh flex-col overflow-hidden">
        <MaintenanceBanner />
        <TeacherTwinBanner />
        <header className="md:hidden sticky top-0 z-20 flex items-center justify-between gap-3 px-3 py-3 bg-primary/95 backdrop-blur text-white shrink-0">
          <div className="flex items-center gap-2 overflow-hidden">
            {!isPlatformExecutive && schoolLogo ? (
              <div className="w-8 h-8 rounded-lg bg-white flex items-center justify-center shrink-0 overflow-hidden">
                <img src={schoolLogo} alt="Logo" className="w-full h-full object-contain" />
              </div>
            ) : isPlatformExecutive ? (
              <div className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-white p-1">
                <img
                  src={platformLogo}
                  alt={`${platformSettings.name} logo`}
                  className="max-h-full max-w-full object-contain"
                />
              </div>
            ) : null}
            <span className="font-bold tracking-tight text-white truncate uppercase">
              {dashboardTitle}
            </span>
          </div>
          <div className="flex items-center gap-1">
            <LanguageSwitcher tone="dark" />
            <AccountMenu tone="dark" />
            <Sheet open={isMobileMenuOpen} onOpenChange={setIsMobileMenuOpen}>
              <SheetTrigger asChild>
                <Button variant="ghost" size="icon" className="text-white">
                  <Menu className="w-6 h-6" />
                </Button>
              </SheetTrigger>
              <SheetContent side="left" className="p-0 border-none w-[88vw] max-w-80">
                <SheetTitle className="sr-only">Navigation Menu</SheetTitle>
                <DashboardSidebar onClose={() => setIsMobileMenuOpen(false)} />
              </SheetContent>
            </Sheet>
          </div>
        </header>

        <header className="hidden md:flex sticky top-0 z-20 items-center justify-between gap-4 border-b border-border/60 bg-background/95 px-8 py-3 backdrop-blur shrink-0">
          <div className="min-w-0">
            <p className="text-[10px] font-black uppercase tracking-[0.24em] text-muted-foreground">
              {t("workspaceLanguage")}
            </p>
            <p className="truncate text-sm font-black text-primary uppercase tracking-tight">
              {dashboardTitle}
            </p>
          </div>
          <div className="flex items-center gap-1">
            <CreditPill className="mr-2" />
            <HeaderNotifications />
            <LanguageSwitcher />
            <AccountMenu />
          </div>
        </header>

        {/* Says when work is being held on this device, and nothing when
            there is none, so it never becomes noise. */}
        <OfflineStatusBar />
        {/* Asks before a heavy AI request, and says when credits run short,
            for every AI feature in the app. */}
        <CreditPromptHost />

        <main className="flex-1 overflow-y-auto">
          <div className="px-3 py-4 sm:px-4 md:p-8 min-h-full flex flex-col">
            <div className="max-w-7xl mx-auto space-y-6 md:space-y-8 animate-in fade-in slide-in-from-bottom-2 duration-500 w-full flex-1">
              <ErrorBoundary fallbackTitle="Something went wrong on our end.">
                {!canOpenExecutiveRoute(user.role, (user as any).allowed_modules, pathname) ? (
                  <ExecutiveNotAssigned />
                ) : canOpen(pathname) ? (
                  <HigherRouteGuard>{children}</HigherRouteGuard>
                ) : (
                  <FeatureUnavailable />
                )}
              </ErrorBoundary>
              <SurveyPrompt />
              <TrainingPortalSpotlight
                roleLabel={roleName(user.role, user)}
                tutorialUrl={getTutorialLinkForSurface(platformSettings?.tutorialLinks, user.role, "web") || "https://youtube.com"}
              />
            </div>
          </div>
        </main>
      </div>
    </div>
  );
}
