import type { Metadata } from "next";
import localFont from "next/font/local";
import type { ReactNode } from "react";
import "./workspace.css";

const geist = localFont({
  src: "./fonts/geist.woff2",
  weight: "100 900",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Unfold · Repository map",
  description:
    "Explore the folders and files of a public GitHub repository at a pinned commit.",
};
export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body className={geist.className}>{children}</body>
    </html>
  );
}
