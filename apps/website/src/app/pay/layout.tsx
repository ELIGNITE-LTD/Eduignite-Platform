import type { Metadata } from "next";
import type { ReactNode } from "react";

// A pay link belongs to whoever holds it: never indexed, never cached.
export const metadata: Metadata = {
  title: "EduIgnite - Pay school fees",
  robots: { index: false, follow: false, nocache: true },
  referrer: "no-referrer",
};

export default function PayLayout({ children }: { children: ReactNode }) {
  return <>{children}</>;
}
