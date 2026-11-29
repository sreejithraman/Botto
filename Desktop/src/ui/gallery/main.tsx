import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import "../styles.ts";
import "./gallery.css";
import { UiGallery } from "./UiGallery.tsx";

// `?theme=light` or `?theme=dark` pins the appearance; otherwise it follows the system.
const theme = new URLSearchParams(window.location.search).get("theme");
if (theme === "light" || theme === "dark") document.documentElement.dataset["theme"] = theme;

const root = document.getElementById("root");
if (!root) throw new Error("Missing #root");
createRoot(root).render(
  <StrictMode>
    <UiGallery />
  </StrictMode>,
);
