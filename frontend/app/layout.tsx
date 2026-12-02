import type { Metadata } from "next";
import { Providers } from "@/components/providers";
import "./globals.css";
export const metadata: Metadata = {
  title: { default: "CareSync · Care, connected.", template: "%s | CareSync" },
  description:
    "Book clinic appointments and keep your care organized with CareSync.",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
  icons: {
    icon: "/icon.svg",
  },
};
export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body>
        <a className="skip-link" href="#main">
          Skip to content
        </a>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
