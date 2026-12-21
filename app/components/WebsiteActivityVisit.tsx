"use client";

import { useEffect } from "react";
import { trackWebsiteActivity } from "../../lib/websiteActivityClient";

export default function WebsiteActivityVisit({ mode }: { mode?: "getstarted" | "discovery" | "marketview" | "myview" }) {
  useEffect(() => {
    const path = window.location.pathname;
    if (mode === "discovery" && path === "/discovery") trackWebsiteActivity("visit_discovery");
    if (mode === "marketview" && path === "/market-view") trackWebsiteActivity("visit_market_intel");
    if (mode === "myview" && path === "/my-view") trackWebsiteActivity("visit_workspace");
  }, [mode]);
  return null;
}
