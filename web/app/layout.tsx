import "./globals.css";
export const metadata = { title: "Chat with your documents" };
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="en"><body>{children}</body></html>;
}
