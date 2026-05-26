import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Jarvis HUD',
  description: 'Holographic Earth — gesture-driven 3D spatial console',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="m-0 p-0 w-screen h-screen overflow-hidden text-white antialiased">
        {children}
      </body>
    </html>
  );
}
