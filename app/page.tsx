import type { Metadata } from "next";
import LandingPageClient from "./LandingPageClient";

export const metadata: Metadata = {
  title: "Capital Conference Database | Conference Intelligence",
  description:
    "Discover and plan capital markets conferences in one structured database, with market intelligence, calendar integration, and beta workspace tools.",
};

export default function HomePage() {
  return <LandingPageClient />;
}
