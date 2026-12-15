"use client";

import { useEffect, useState } from "react";
import CopyLinkMockup from "../calendar-setup/CopyLinkMockup";

export default function OutlookFeedLink({ fallbackUrl }: { fallbackUrl: string }) {
  const [feedUrl, setFeedUrl] = useState(fallbackUrl);

  useEffect(() => {
    const stored = window.sessionStorage.getItem("ccc:outlook-feed-url");
    window.sessionStorage.removeItem("ccc:outlook-feed-url");
    if (stored && /^https:\/\//.test(stored)) setFeedUrl(stored);
  }, []);

  if (!feedUrl) return <p style={{ color: "#c8d8ec" }}>Open this page from Calendar Sync to copy your subscription link.</p>;

  return (
    <CopyLinkMockup
      feedUrl={feedUrl}
      displayFeedUrl={feedUrl}
      borderColor="rgba(59,130,246,0.34)"
      buttonBorderColor="#2563eb"
      buttonBgColor="#2563eb"
      dark
      title="Your CCC live feed link"
      subtitle="Copy this ICS subscription link, then add it in Outlook."
      copiedLabel="Live feed link copied."
    />
  );
}
