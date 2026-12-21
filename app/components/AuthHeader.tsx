"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import navLogo from "../../public/nav-database-logo.png";

export default function AuthHeader() {
  const path = usePathname();
  if (path === "/account/create" || path === "/account/sign-in" || path === "/account/forgot-password") return null;

  return (
    <header className="ccc-auth-header">
      <div className="ccc-auth-header-inner">
        <Link href="/" aria-label="Capital Conference Database home" className="ccc-auth-header-logo">
          <img src={navLogo.src} alt="Capital Conference Database" />
        </Link>
        {path !== "/account/sign-in" && path !== "/account" ? (
          <Link href="/account/sign-in" className="ccc-auth-header-login">Log In</Link>
        ) : null}
      </div>
    </header>
  );
}
