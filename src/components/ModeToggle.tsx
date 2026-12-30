"use client";

import { Moon, Sun } from "lucide-react";

export function ModeToggle() {
  function flip() {
    const root = document.documentElement;
    const next = root.dataset.mode === "night" ? "day" : "night";
    root.dataset.mode = next;
    try {
      localStorage.setItem("ll-mode", next);
    } catch {}
  }
  return (
    <button className="mode" onClick={flip} aria-label="Switch day or night">
      <Sun className="d" size={15} />
      <Moon className="n" size={15} />
    </button>
  );
}
