import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "VoxStudio — AI Voice Synthesis & Instant Voice Cloning",
  description:
    "Local-first AI speech synthesis, English & Hindi neural voices, instant voice cloning, and developer TTS API.",
};

const THEME_INIT_SCRIPT = `
(function() {
  try {
    var saved = window.localStorage.getItem('voxstudio-theme');
    var theme = saved === 'light' || saved === 'dark' ? saved : 'dark';
    var root = document.documentElement;
    root.dataset.theme = theme;
    root.classList.remove('dark', 'light');
    root.classList.add(theme);
    root.style.colorScheme = theme;
  } catch (e) {}
})();
`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark" data-theme="dark" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="min-h-screen bg-[#09090b] text-zinc-100 antialiased">{children}</body>
    </html>
  );
}
