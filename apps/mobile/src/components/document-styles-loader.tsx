"use client";

import { useEffect } from "react";
import { useAuth } from "@/lib/auth-context";
import { loadDocumentStyles } from "@/lib/document-styles";

/** Loads the signed-in user's school document styles (Document Settings) for every generator. */
export function DocumentStylesLoader() {
  const { user } = useAuth();
  const schoolId = user?.school?.id || null;
  useEffect(() => {
    void loadDocumentStyles(schoolId);
  }, [schoolId]);
  return null;
}
