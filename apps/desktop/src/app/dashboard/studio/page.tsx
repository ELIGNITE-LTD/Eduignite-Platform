"use client";

import { hasExecutiveModule } from "@/lib/executive-modules";
import { useAuth } from "@/lib/auth-context";
import { StudioManager } from "@/components/studio/studio-manager";
import { useTr } from "@/components/school-website/shared";

/** Founders' Studio: tutorial videos produced overnight. Access is enforced by the server. */
export default function StudioPage() {
  const { user } = useAuth();
  const tr = useTr();

  if (hasExecutiveModule(user as any, "studio")) return <StudioManager />;

  return (
    <p className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">
      {tr("Studio is not available for your account.", "Studio n'est pas disponible pour votre compte.")}
    </p>
  );
}
