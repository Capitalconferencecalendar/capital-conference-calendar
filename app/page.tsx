import type { Metadata } from "next";
import LandingPageClient from "./LandingPageClient";
import { legalDocuments } from "../lib/accountAccessServer";

export const metadata: Metadata = {
  title: "Capital Conference Database | Private Beta",
  description:
    "Private beta for capital markets conference intelligence across market attention, access, timing, and relationship-driven signals.",
};

export default function HomePage() {
  return <LandingPageClient registrationOpen={Boolean(legalDocuments())} />;
}
