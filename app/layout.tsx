import type { Metadata } from "next";
import "./globals.css";

const siteUrl = new URL(process.env.NEXT_PUBLIC_CALENDAR_ORIGIN || "");
if (siteUrl.protocol !== "https:") throw new Error("Hosted Development requires an HTTPS calendar origin.");

export const metadata: Metadata = {
  metadataBase: siteUrl,
  title: "Capital Conference Database",
  description: "Capital markets conference database and live calendar feeds.",
  alternates: {
    canonical: "/",
  },
  openGraph: {
    type: "website",
    url: "/",
    title: "Capital Conference Database",
    description: "Capital markets conference database and live calendar feeds.",
  },
  robots: { index: false, follow: false, noarchive: true },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body
        style={{
          margin: 0,
          backgroundColor: "#f3f6f9",
          color: "#0f172a",
          fontFamily: "var(--font-body), Arial, sans-serif",
        }}
      >
        {children}
      </body>
    </html>
  );
}
