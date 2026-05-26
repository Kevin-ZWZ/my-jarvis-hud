'use client';

import React from 'react';
import { JarvisPassthrough } from '../components/engine/JarvisPassthrough';

export default function JarvisConsole() {
  return (
    <main className="relative w-screen h-screen overflow-hidden bg-[#0b1d3a] text-slate-100 select-none">
      <JarvisPassthrough />
    </main>
  );
}
