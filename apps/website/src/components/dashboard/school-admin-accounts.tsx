"use client";

import { useEffect, useState } from "react";
import { KeyRound, Loader2, ShieldCheck } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { getApiErrorMessage } from "@/lib/api/errors";
import { usersService, type SchoolAdminAccount } from "@/lib/api/services/users.service";
import { PasswordResetDialog, type PasswordResetTarget } from "@/components/dashboard/password-reset-dialog";

/**
 * Founders only (CEO / CTO): a school's principal and vice principal accounts,
 * each with a button that issues a new password. For administrators who have
 * lost their password and no longer use their email address.
 */
export function SchoolAdminAccounts({ schoolId }: { schoolId: string }) {
  const [admins, setAdmins] = useState<SchoolAdminAccount[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [resetting, setResetting] = useState<PasswordResetTarget | null>(null);
  const [reloads, setReloads] = useState(0);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError("");
    usersService
      .getSchoolAdminAccounts(schoolId)
      .then((rows) => alive && setAdmins(rows))
      .catch((e) => alive && setError(getApiErrorMessage(e, "Could not load the admin accounts.")))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [schoolId, reloads]);

  return (
    <div className="bg-primary/5 p-6 rounded-[2rem] border border-primary/10 space-y-4">
      <div className="border-b pb-2">
        <h3 className="font-black text-primary uppercase text-xs tracking-[0.2em] opacity-40">School admin accounts</h3>
        <p className="mt-1 text-xs text-muted-foreground">
          If an administrator has lost their password and no longer uses their email, give them a new one here.
          They choose their own when they next sign in.
        </p>
      </div>
      {loading ? (
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading...
        </div>
      ) : error ? (
        <p className="rounded-xl bg-red-50 p-3 text-sm font-medium text-red-700">{error}</p>
      ) : admins.length === 0 ? (
        <p className="text-sm text-muted-foreground">This school has no administrator account yet.</p>
      ) : (
        <div className="space-y-2">
          {admins.map((admin) => (
            <div key={admin.id} className="flex flex-col gap-3 rounded-2xl bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <ShieldCheck className="h-4 w-4 shrink-0 text-primary/60" />
                  <p className="truncate text-sm font-bold text-primary">{admin.name || admin.matricule}</p>
                  <Badge variant="secondary" className="text-[9px] font-black uppercase">{admin.role_label}</Badge>
                  {!admin.is_active ? <Badge variant="destructive" className="text-[9px] font-black uppercase">Inactive</Badge> : null}
                  {admin.must_change_password ? (
                    <Badge className="bg-amber-100 text-[9px] font-black uppercase text-amber-800 hover:bg-amber-100">Temporary password</Badge>
                  ) : null}
                </div>
                <p className="mt-1 truncate font-mono text-xs text-muted-foreground">
                  {admin.matricule}
                  {admin.email ? ` · ${admin.email}` : ""}
                </p>
              </div>
              <Button
                variant="outline"
                size="sm"
                className="h-10 shrink-0 gap-2 rounded-xl font-bold"
                onClick={() => setResetting({ id: admin.id, name: admin.name || admin.matricule, matricule: admin.matricule })}
              >
                <KeyRound className="h-4 w-4" /> Reset password
              </Button>
            </div>
          ))}
        </div>
      )}
      <PasswordResetDialog
        person={resetting}
        roleNoun="school administrator"
        onClose={() => {
          setResetting(null);
          setReloads((n) => n + 1);
        }}
      />
    </div>
  );
}
