import "./globals.css";

export const metadata = {
  title: "Studio Video QC | Creator Studios + Photografik Studios",
  description: "Internal first-pass video QC preflight tool with verified zero-retention cleanup.",
};

export default function RootLayout({ children }) {
  return (
    <html lang="en" className="dark">
      <body className="antialiased min-h-screen bg-zinc-950 text-zinc-100">
        {children}
      </body>
    </html>
  );
}
