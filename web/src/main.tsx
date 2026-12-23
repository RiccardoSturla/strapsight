import "@fontsource-variable/archivo/wdth.css";
import "./styles.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { server } from "./api";

const backend = import.meta.env.MODE === "browser" ? (await import("./browser")).browser : server;
const root = document.getElementById("root");
if (root)
  createRoot(root).render(
    <StrictMode>
      <App backend={backend} />
    </StrictMode>,
  );
