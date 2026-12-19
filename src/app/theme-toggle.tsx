"use client";

import { useEffect, useState } from "react";
import { secondaryButton } from "./dashboard-ui";
import { Moon, Sun } from "lucide-react";

export default function ThemeToggle() {
  const [light, setLight] = useState(false);

  useEffect(() => {
    const saved = localStorage.getItem("opsfleet-theme") === "light";
    document.documentElement.dataset.theme = saved ? "light" : "dark";
    const frame = requestAnimationFrame(() => setLight(saved));
    return () => cancelAnimationFrame(frame);
  }, []);

  function toggle() {
    const theme = light ? "dark" : "light";
    document.documentElement.dataset.theme = theme;
    localStorage.setItem("opsfleet-theme", theme);
    setLight(!light);
  }

  return (
    <button
      className={secondaryButton + " px-2.5"}
      title={light ? "Dark view" : "Light view"}
      onClick={toggle}
      aria-label="Light mode"
      aria-pressed={light}
    >
      {light ? <Moon size={16} /> : <Sun size={16} />}
    </button>
  );
}
