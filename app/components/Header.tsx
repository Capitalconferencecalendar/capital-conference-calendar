"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import { createSupabaseBrowserClient } from "../../lib/supabase/browser";
import { getSupabaseConfig } from "../../lib/supabase/config";
import { accountsEnabled } from "../../lib/accountsVisibility";
import { getVerifiedWorkspaceUser, invalidateWorkspaceAuth, subscribeWorkspaceFocus } from "../../lib/supabase/workspaceRefresh";
import { trackWebsiteActivity } from "../../lib/websiteActivityClient";
import PlatformFeedback from "./PlatformFeedback";
import AccountMonogram from "./AccountMonogram";
import { profileInitials } from "../../lib/profileInitials";

type HeaderProps = {
  active?: "dashboard" | "events" | "feeds" | "submit" | "help" | "about" | "contact" | "legal" | "subscribe" | "account";
  searchQuery?: string;
  workspaceMode?: "getstarted" | "discovery" | "marketview" | "myview";
};

const accountsNavigationEnabled = accountsEnabled;

const resources = [
  { href: "/about", label: "About CCC", icon: "about" },
  { href: "/contact", label: "Contact Us", icon: "contact" },
  { href: "/submit", label: "Submit a Conference", icon: "submit" },
  { href: "/legal", label: "Legal & Privacy", icon: "legal" },
] as const;

function NavigationMenu({ mobile, children }: { mobile?: boolean; children: React.ReactNode }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const links = useRef<HTMLElement>(null);

  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [open]);

  return <div ref={root} className={mobile ? "ccc-mobile-menu" : "ccc-resources"}
    onBlur={event => {
      if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
    }}
    onKeyDown={event => {
      if (event.key === "Escape" && open) {
        event.preventDefault();
        setOpen(false);
        trigger.current?.focus();
        return;
      }
      if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
      if (!open && (event.key === "Home" || event.key === "End")) return;
      event.preventDefault();
      const items = Array.from(links.current?.querySelectorAll("a") ?? []);
      const index = items.indexOf(event.target as HTMLAnchorElement);
      const last = items.length - 1;
      const next = event.key === "Home" ? 0 : event.key === "End" ? last
        : event.key === "ArrowUp" ? (index <= 0 ? last : index - 1)
        : (index === last ? 0 : index + 1);
      setOpen(true);
      requestAnimationFrame(() => items[next]?.focus());
    }}>
    <button ref={trigger} type="button" aria-expanded={open} aria-controls={id}
      aria-label={mobile ? "Open utility menu" : undefined} onClick={() => setOpen(value => !value)}>
      {mobile ? <><span aria-hidden="true">&#9776;</span>Menu</> : <>Resources
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor"
          strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
      </>}
    </button>
    <nav ref={links} id={id} aria-label={mobile ? "Platform navigation" : "Resources"} hidden={!open}
      onClick={event => { if ((event.target as Element).closest("a")) setOpen(false); }}>
      {children}
    </nav>
  </div>;
}

function NavIcon({ name }: { name: "dashboard" | "about" | "contact" | "legal" | "subscribe" | "submit" }) {
  const common = {
    width: 14,
    height: 14,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 2,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
  };

  if (name === "dashboard") {
    return (
      <svg {...common} aria-hidden="true">
        <rect x="3" y="3" width="8" height="8" rx="1.5" />
        <rect x="13" y="3" width="8" height="5" rx="1.5" />
        <rect x="13" y="10" width="8" height="11" rx="1.5" />
        <rect x="3" y="13" width="8" height="8" rx="1.5" />
      </svg>
    );
  }

  if (name === "about") {
    return (
      <svg {...common} aria-hidden="true">
        <circle cx="12" cy="12" r="9" />
        <path d="M12 10v7M12 7h.01" />
      </svg>
    );
  }

  if (name === "contact") {
    return (
      <svg {...common} aria-hidden="true">
        <rect x="3" y="5" width="18" height="14" rx="2" />
        <path d="m4 7 8 6 8-6" />
      </svg>
    );
  }

  if (name === "legal") {
    return (
      <svg {...common} aria-hidden="true">
        <path d="M12 3 5 6v6c0 5 3.4 8.3 7 9 3.6-.7 7-4 7-9V6l-7-3Z" />
        <path d="M9 12h6" />
      </svg>
    );
  }

  if (name === "subscribe") {
    return (
      <svg {...common} aria-hidden="true">
        <path d="M14 5a3 3 0 0 0-6 0c0 7-3 8-3 8h12s-3-1-3-8" />
        <path d="M10.2 17a2 2 0 0 0 3.6 0" />
      </svg>
    );
  }

  return (
    <svg {...common} aria-hidden="true">
      <rect x="4" y="4" width="16" height="16" rx="3" />
      <path d="M12 8v8M8 12h8" />
    </svg>
  );
}

function TopNavLink({
  href,
  label,
  icon,
  isActive,
  compact = false,
}: {
  href: string;
  label: string;
  icon?: "dashboard" | "about" | "contact" | "legal" | "subscribe" | "submit";
  isActive?: boolean;
  compact?: boolean;
}) {
  const isSubmit = icon === "submit" || label === "Submit";
  const isDesktopSecondary = !compact && (label === "About" || label === "Contact" || label === "Submit");
  return (
    <Link
      href={href}
      className={isDesktopSecondary ? "ccc-header-utility-secondary" : undefined}
      style={{
        textDecoration: "none",
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        minWidth: compact ? "62px" : label === "Submit" ? "72px" : "64px",
        maxWidth: compact ? "74px" : label === "Contact" ? "74px" : label === "Submit" ? "76px" : "68px",
        height: compact ? "44px" : "36px",
        padding: compact ? "3px 5px" : "0 10px",
        borderRadius: compact ? "10px" : "8px",
        color: isActive ? "#ffffff" : "#1e293b",
        background: isActive
          ? "linear-gradient(180deg, #1d4f91 0%, #0f3d75 100%)"
          : "#eef3f8",
        border: isActive
          ? "1px solid rgba(15, 61, 117, 0.28)"
          : isSubmit
            ? "1px solid rgba(85, 145, 255, 0.72)"
            : "1px solid #cfd9e6",
        boxShadow: isActive
          ? "0 6px 18px rgba(15, 23, 42, 0.14)"
          : isSubmit
            ? "0 0 0 1px rgba(113, 176, 255, 0.18), 0 0 14px rgba(65, 132, 255, 0.2)"
            : "0 1px 4px rgba(15, 23, 42, 0.05)",
        fontSize: compact ? "9px" : "10.5px",
        fontWeight: isDesktopSecondary ? 560 : 850,
        letterSpacing: compact ? "0" : "0.01em",
        lineHeight: 1,
        whiteSpace: "nowrap",
      }}
    >
      {label}
    </Link>
  );
}

function WorkspaceNavButton({
  href,
  label,
  isActive,
}: {
  href: string;
  label: string;
  isActive?: boolean;
}) {
  return (
    <Link
      href={href}
      aria-current={isActive ? "page" : undefined}
      style={{
        textDecoration: "none",
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        minWidth: href === "/market-view" ? "118px" : "108px",
        maxWidth: href === "/market-view" ? "124px" : "114px",
        height: "42px",
        padding: "0 10px",
        borderRadius: "10px",
        color: "#eef6ff",
        background: isActive
          ? "#2f6df6"
          : "linear-gradient(180deg, rgba(34,88,188,0.98) 0%, rgba(23,62,143,0.98) 100%)",
        border: isActive
          ? "1px solid rgba(147,197,253,0.55)"
          : "1px solid rgba(108, 165, 245, 0.42)",
        boxShadow: isActive
          ? "0 0 0 1px rgba(59,130,246,0.18)"
          : "0 6px 16px rgba(22, 61, 145, 0.16), inset 0 1px 0 rgba(255,255,255,0.05)",
        fontSize: "13px",
        fontWeight: 850,
        letterSpacing: "0.01em",
        lineHeight: 1,
        whiteSpace: "nowrap",
      }}
    >
      {label}
    </Link>
  );
}

export default function Header({
  active = "dashboard",
  searchQuery = "",
  workspaceMode,
}: HeaderProps) {
  const [query, setQuery] = useState(searchQuery);
  const [compactNav, setCompactNav] = useState(false);
  const [accountState, setAccountState] = useState<"loading" | "authenticated" | "anonymous">(
    () => getSupabaseConfig() ? "loading" : "anonymous"
  );
  const [accountInitials, setAccountInitials] = useState<string | null>(null);

  useEffect(() => {
    const supabase = createSupabaseBrowserClient();
    if (!supabase) return;
    let mounted = true;
    let version = 0;
    let verifiedUserId: string | null = null;
    const refresh = () => {
      const current = ++version;
      void getVerifiedWorkspaceUser(supabase).then(async ({ user, error }) => {
        if (!mounted || current !== version) return;
        if (error || !user?.id) {
          verifiedUserId = null;
          setAccountState("anonymous");
          setAccountInitials(null);
          return;
        }
        if (verifiedUserId !== user.id) setAccountState("loading");
        verifiedUserId = user.id;
        const { data: profile } = await supabase.from("profiles")
          .select("first_name,last_name").eq("user_id", user.id).maybeSingle();
        if (mounted && current === version) {
          setAccountInitials(profileInitials(profile));
          setAccountState("authenticated");
        }
      });
    };
    refresh();
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "SIGNED_OUT") {
        invalidateWorkspaceAuth();
        version += 1;
        verifiedUserId = null;
        setAccountState("anonymous");
        setAccountInitials(null);
      } else if (event === "SIGNED_IN" && verifiedUserId !== (session?.user.id || null)) {
        invalidateWorkspaceAuth();
        version += 1;
        setAccountState("loading");
        window.setTimeout(refresh, 0);
      } else if (event === "TOKEN_REFRESHED") {
        invalidateWorkspaceAuth();
        window.setTimeout(refresh, 0);
      }
    });
    const unsubscribeFocus = subscribeWorkspaceFocus(refresh);
    window.addEventListener("ccc:profile-saved", refresh);
    return () => {
      mounted = false;
      window.removeEventListener("ccc:profile-saved", refresh);
      subscription.unsubscribe();
      unsubscribeFocus();
    };
  }, []);

  useEffect(() => {
    const mq = window.matchMedia("(max-width: 1023px)");
    const syncCompact = () => setCompactNav(mq.matches);
    syncCompact();
    mq.addEventListener("change", syncCompact);
    return () => mq.removeEventListener("change", syncCompact);
  }, []);

  const isDiscoveryActive = workspaceMode === "discovery";
  const isMarketViewActive = workspaceMode === "marketview";
  const isMyViewActive = workspaceMode === "myview";
  const accountHref = accountState === "anonymous" ? "/account/sign-in" : "/account";
  const accountLabel = accountState === "anonymous" ? "Log In" : "My Account";
  const feedbackSection = workspaceMode === "discovery" ? "discovery"
    : workspaceMode === "marketview" ? "market_intel"
      : workspaceMode === "myview" ? "workspace" : active === "account" ? "account" : null;
  const consolidated = accountsNavigationEnabled && feedbackSection && accountState !== "anonymous";
  // Keep the same keyed dialog across compact and desktop layouts so drafts survive resizing.
  const feedback = feedbackSection && accountState === "authenticated"
    ? <PlatformFeedback key="feedback" section={feedbackSection} /> : null;

  return (
    <header
      style={{
        position: "fixed",
        top: "36px",
        left: 0,
        right: 0,
        zIndex: 49,
        background:
          "radial-gradient(120% 220% at 50% -120%, rgba(37,99,235,0.22) 0%, rgba(243,246,250,0) 55%), linear-gradient(180deg, rgba(234,241,250,0.97) 0%, rgba(243,246,250,0.95) 100%)",
        backdropFilter: "blur(10px)",
        borderBottom: "1px solid rgba(148, 163, 184, 0.28)",
      }}
    >
      <div
        className={consolidated ? "ccc-header-grid ccc-working-header" : "ccc-header-grid"}
        style={{
          maxWidth: compactNav ? "100%" : "1720px",
          margin: "0 auto",
          padding: compactNav ? "8px 12px" : "10px 16px",
          display: "grid",
          gridTemplateColumns: compactNav ? "auto minmax(0, 1fr)" : "var(--logo-width, 236px) minmax(0, 1fr) auto",
          gridTemplateAreas: compactNav
            ? "\"actions logo\" \"search search\""
            : "\"logo search actions\"",
          alignItems: "center",
          gap: compactNav ? "10px" : "var(--header-gap, 14px)",
        }}
      >
        <Link
          href="/"
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: compactNav ? "flex-start" : "flex-start",
            gap: "10px",
            textDecoration: "none",
            color: "#0f172a",
            width: "100%",
            minWidth: 0,
            gridArea: "logo",
            justifySelf: compactNav ? "start" : "start",
            position: "relative",
            zIndex: 3,
            flexShrink: 0,
            overflow: "visible",
          }}
        >
          <img
            src="/nav-database-logo.png"
            alt="Capital Conference Database"
            loading="eager"
            decoding="sync"
            style={{
              height: compactNav ? "42px" : "38px",
              width: "auto",
              objectFit: "contain",
              display: "block",
              maxWidth: compactNav || consolidated ? "50%" : "100%",
              objectPosition: "left center",
              transform: "scale(2)",
              transformOrigin: "left center",
              visibility: "visible",
              opacity: 1,
            }}
          />

        </Link>

        <form
          className="ccc-header-search ccc-header-core-group"
          action="/discovery"
          method="get"
          onSubmit={(event) => {
            event.preventDefault();
            const params = new URLSearchParams();
            const value = query.trim();
            if (value) params.set("q", value);
            if (value) trackWebsiteActivity("search_used");
            const queryString = params.toString();
            window.location.assign(queryString ? `/discovery?${queryString}` : "/discovery");
          }}
          style={{
            display: compactNav ? "flex" : "grid",
            alignItems: "center",
            gap: compactNav ? "8px" : "10px",
            minWidth: 0,
            justifySelf: "center",
            width: "100%",
            maxWidth: "100%",
            gridArea: "search",
            justifyContent: compactNav ? "flex-start" : undefined,
            gridTemplateColumns: compactNav ? undefined : "auto minmax(0, 1fr) auto",
          }}
        >
          {!compactNav ? (
            <div
              style={{
                display: "flex",
                justifyContent: "flex-end",
                minWidth: 0,
              }}
            >
              <WorkspaceNavButton
                href="/discovery"
                label="Discovery"
                isActive={isDiscoveryActive}
              />
            </div>
          ) : null}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: compactNav ? "8px" : "10px",
              width: compactNav ? "100%" : "auto",
              justifyContent: "center",
              minWidth: 0,
            }}
          >
            <div
              style={{
                position: "relative",
                width: "100%",
                minWidth: 0,
                flex: compactNav ? 1 : "0 1 auto",
              }}
            >
              <input
                type="text"
                name="q"
                aria-label="Search conferences"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search conferences, organizers, cities, sectors..."
                style={{
                  width: "100%",
                  height: compactNav ? "40px" : "42px",
                  borderRadius: "12px",
                  border: "1px solid #d5dde7",
                  backgroundColor: "#ffffff",
                  padding: query ? "0 var(--query-space, 132px) 0 12px" : "0 var(--search-space, 96px) 0 12px",
                  fontSize: compactNav ? "12.5px" : "12px",
                  color: "#0f172a",
                  boxSizing: "border-box",
                }}
              />

              <button
                type="submit"
                style={{
                  position: "absolute",
                  right: "5px",
                  top: "5px",
                  bottom: "5px",
                  minWidth: compactNav ? "66px" : "var(--search-button, 76px)",
                  padding: compactNav ? "0 10px" : "0 var(--search-padding, 12px)",
                  borderRadius: "9px",
                  border: "1px solid rgba(10, 29, 52, 0.88)",
                  background: "linear-gradient(180deg, #10253f 0%, #08192d 100%)",
                  color: "#ffffff",
                  fontSize: compactNav ? "11px" : "12px",
                  fontWeight: 850,
                  cursor: "pointer",
                  whiteSpace: "nowrap",
                  boxShadow: "0 6px 14px rgba(5, 18, 32, 0.28), inset 0 1px 0 rgba(255,255,255,0.04)",
                }}
              >
                Search
              </button>

              {query ? (
                <button
                  type="button"
                  onClick={() => setQuery("")}
                  aria-label="Clear search"
                  title="Clear search"
                  style={{
                    position: "absolute",
                    top: "50%",
                    right: compactNav ? "84px" : "var(--clear-offset, 94px)",
                    transform: "translateY(-50%)",
                    height: "26px",
                    width: "26px",
                    borderRadius: "8px",
                    border: "1px solid rgba(15, 40, 70, 0.35)",
                    background: "linear-gradient(180deg, #244664 0%, #15314d 100%)",
                    color: "#ffffff",
                    fontSize: "17px",
                    fontWeight: 800,
                    cursor: "pointer",
                    lineHeight: 1,
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    boxShadow: "0 2px 6px rgba(5, 18, 32, 0.2)",
                  }}
                >
                  ×
                  </button>
                ) : null}
              </div>
          </div>
          {!compactNav ? (
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "flex-start",
                gap: "8px",
                minWidth: 0,
              }}
            >
              <WorkspaceNavButton
                href="/market-view"
                label="Market Intel"
                isActive={isMarketViewActive}
              />
              {accountsNavigationEnabled ? <WorkspaceNavButton href="/my-view" label="Workspace" isActive={isMyViewActive} /> : null}
            </div>
          ) : null}
        </form>

        <div
          className="ccc-header-actions"
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: compactNav ? "flex-start" : "flex-end",
            gap: compactNav ? "8px" : "8px",
            flexWrap: compactNav ? "wrap" : "nowrap",
            position: "relative",
            gridArea: "actions",
            justifySelf: compactNav ? "start" : "end",
          }}
        >
          {compactNav ? (
            <>
              {feedback ?? (consolidated && <span className="ccc-feedback-reserve" aria-hidden="true" />)}
              <NavigationMenu mobile>
                {[
                  { href: "/get-started", label: "Get Started", active: workspaceMode === "getstarted" },
                  { href: "/discovery", label: "Discovery", active: isDiscoveryActive },
                  { href: "/market-view", label: "Market Intel", active: isMarketViewActive },
                  ...(accountsNavigationEnabled ? [
                    { href: "/my-view", label: "Workspace", active: isMyViewActive },
                    { href: accountHref, label: accountLabel, active: active === "account" },
                  ] : []),
                ].map(item => item.href === "/account" && accountState === "loading" ? (
                  <AccountMonogram key={item.href} size="mobile" initials={null} />
                ) : (
                  <Link key={item.href} href={item.href} aria-label={item.label}
                    aria-current={item.active ? "page" : undefined} className="ccc-menu-link">
                    {item.href === "/account" && <AccountMonogram initials={accountInitials} size="mobile" />}
                    {item.label}
                  </Link>
                ))}
                <span>Resources</span>
                {resources.map(item => (
                  <Link key={item.href} href={item.href} className="ccc-menu-link"
                    aria-current={active === item.icon ? "page" : undefined}>
                    <NavIcon name={item.icon} />{item.label}
                  </Link>
                ))}
                <Link href="/subscribe" className="ccc-menu-link" aria-current={active === "subscribe" ? "page" : undefined}>
                  <NavIcon name="subscribe" />Subscribe
                </Link>
              </NavigationMenu>
            </>
          ) : (
            <>
              {consolidated ? (
                <>
                  <span className="ccc-utility-divider" aria-hidden="true" />
                  <NavigationMenu>
                    {resources.map(item => <Link key={item.href} href={item.href}>
                      <NavIcon name={item.icon} />{item.label}
                    </Link>)}
                  </NavigationMenu>
                </>
              ) : (
                <>
                  <details className="ccc-header-utility-menu">
                    <summary aria-label="More navigation">More</summary>
                    <nav aria-label="Secondary navigation">
                      <Link href="/about">About</Link>
                      <Link href="/contact">Contact</Link>
                      <Link href="/submit">Submit</Link>
                    </nav>
                  </details>
                  <span className="ccc-header-utility-secondary" aria-hidden="true"
                    style={{ width: 1, height: 28, marginLeft: 10, marginRight: 12,
                      background: "rgba(107,157,210,0.24)", flex: "0 0 auto" }} />
                  <TopNavLink href="/about" label="About" isActive={active === "about"} />
                  <TopNavLink href="/contact" label="Contact" isActive={active === "help"} />
                  <TopNavLink href="/submit" label="Submit" icon="submit" isActive={active === "submit"} />
                </>
              )}
              {feedback ?? (consolidated && <span className="ccc-feedback-reserve" aria-hidden="true" />)}
              {accountsNavigationEnabled && (accountState === "loading" ? (
                <AccountMonogram initials={null} />
              ) : accountState === "authenticated" ? (
                <Link href="/account" className="ccc-account-link" aria-label="My Account" title="My Account"
                  aria-current={active === "account" ? "page" : undefined}>
                  <AccountMonogram initials={accountInitials} />
                </Link>
              ) : <TopNavLink href={accountHref} label="Log In" isActive={active === "account"} />)}
            </>
          )}
        </div>
      </div>
    </header>
  );
}
