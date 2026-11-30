import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import "../../../../ui/styles.ts";
import "../../replies/replies.css";
import "./viewer.css";
import { PreviewViewer } from "./PreviewViewer.tsx";

const root = document.getElementById("root");
if (!root) throw new Error("Missing #root");
createRoot(root).render(
  <StrictMode>
    <PreviewViewer />
  </StrictMode>,
);
