import type { Metadata } from "next";
import Link from "next/link";
import { pageMetadata } from "@/lib/seo";
import { SITE } from "@/lib/public-site";
import { LegalPage, type LegalSection } from "@/components/public/legal-page";

// Google Play links to this page from the EduIgnite store listing (Data
// safety: "Delete app account" and "Manage app data"), so it must keep its
// address, name the app, show the steps first, and say what is kept.
const PAGE = {
  title: "Delete your EduIgnite account | EduIgnite",
  description:
    "How to have your EduIgnite account, or some of its data, deleted: the steps, what is deleted, what is kept and for how long. Covers the EduIgnite app on Google Play, the website and the desktop app.",
  path: "/account-deletion",
};

export const metadata: Metadata = pageMetadata(PAGE);

const UPDATED = "17 December 2026";

const mail = <a href={`mailto:${SITE.email}`}>{SITE.email}</a>;

const SECTIONS: LegalSection[] = [
  {
    id: "delete-account",
    title: "How to delete your account",
    body: (
      <>
        <p>
          The EduIgnite app on Google Play, the website and the EduIgnite desktop app all use the same account, so
          deleting it removes it everywhere. You can ask in either of two ways.
        </p>
        <ol>
          <li>
            <strong>Ask your school.</strong> Your account was created by your school, and the school&rsquo;s
            administrator can delete it permanently from the EduIgnite dashboard. This is usually the quickest way.
          </li>
          <li>
            <strong>Or write to us at {mail}</strong> with the subject &ldquo;Delete my account&rdquo;. Give your name,
            your EduIgnite ID (matricule) and the name of your school. If you can, send it from the email address on
            your account.
          </li>
        </ol>
        <p>Then:</p>
        <ol>
          <li>We check that the request comes from you, or, for a student, from a parent or the school.</li>
          <li>We tell your school, then delete the account within one month.</li>
          <li>We email you when it is done.</li>
        </ol>
        <p>Deletion is permanent: a deleted account and its data cannot be brought back.</p>
      </>
    ),
  },
  {
    id: "what-is-deleted",
    title: "What is deleted",
    body: (
      <>
        <p>Your account and everything linked to it, including:</p>
        <ul>
          <li>your profile, name, contact details, ID and photo;</li>
          <li>for a student: the student record, marks, attendance, report cards and fee records held in EduIgnite;</li>
          <li>messages, posts and files you added;</li>
          <li>your history with the EduIgnite AI assistant and the Telegram bot;</li>
          <li>the device identifiers used to send you notifications.</li>
        </ul>
      </>
    ),
  },
  {
    id: "what-is-kept",
    title: "What we keep, and for how long",
    body: (
      <ul>
        <li>
          <strong>Payments made to EduIgnite</strong> (for example AI credits or subscriptions paid by mobile money):
          kept only for as long as accounting and tax rules require, then deleted.
        </li>
        <li>
          <strong>Backups:</strong> copies of the database are kept for a limited time so we can recover from a fault.
          Deleted data drops out of them as they are replaced, and is never put back into the live service.
        </li>
        <li>
          <strong>Server logs:</strong> kept for a short period, then deleted.
        </li>
        <li>
          <strong>Documents already handed out:</strong> report cards, certificates or transcripts your school has
          already printed or sent are outside EduIgnite and stay with the school.
        </li>
      </ul>
    ),
  },
  {
    id: "delete-some-data",
    title: "Deleting some data but keeping your account",
    body: (
      <>
        <p>
          You can ask for only part of your data to be deleted, for example your photo, a post, a message, a file you
          uploaded or your AI history. Ask your school&rsquo;s administrator, or write to {mail} with the subject
          &ldquo;Delete some of my data&rdquo; and say what you want removed.
        </p>
        <p>
          We answer within one month. If something cannot be deleted, for example a record your school must keep, we
          tell you what it is and why.
        </p>
      </>
    ),
  },
  {
    id: "questions",
    title: "Questions",
    body: (
      <p>
        The <Link href="/privacy">Privacy Policy</Link> explains what data EduIgnite collects and why. For anything
        else about deleting your data, write to {mail}.
      </p>
    ),
  },
];

export default function AccountDeletionPage() {
  return (
    <LegalPage
      current="/account-deletion"
      title="Delete your account and data"
      updated={UPDATED}
      summary={
        <p>
          How to have your EduIgnite account, or some of its data, deleted. This applies to the EduIgnite app on Google
          Play, the website eduignite.online and the EduIgnite desktop app.
        </p>
      }
      sections={SECTIONS}
    />
  );
}
