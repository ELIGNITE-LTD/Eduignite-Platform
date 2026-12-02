"use client";

import { useEffect } from "react";
import { useAuth } from "@/lib/auth-context";
import { useI18n } from "@/lib/i18n-context";

/**
 * A francophone school opens in French, an anglophone one in English. Bilingual schools keep whatever the person or their
 * browser already uses. A language picked by hand always wins.
 */
export function SchoolLanguageSync() {
  const { user } = useAuth();
  const { setSchoolDefault } = useI18n();
  const subsystem = user?.school?.subsystem;

  useEffect(() => {
    if (subsystem === "francophone") setSchoolDefault("fr");
    else if (subsystem === "anglophone") setSchoolDefault("en");
  }, [subsystem, setSchoolDefault]);

  return null;
}
