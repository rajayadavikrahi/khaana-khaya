import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { RouterProvider, createBrowserRouter } from "react-router";
import { LandingPage } from "./landing/LandingPage";
import { SpikeWsPage } from "./pages/SpikeWsPage";
import "./index.css";

const router = createBrowserRouter([
  { path: "/", element: <LandingPage /> },
  { path: "/spike/ws", element: <SpikeWsPage /> },
]);

const rootElement = document.getElementById("root");
if (!rootElement) throw new Error("Missing #root element in index.html");

createRoot(rootElement).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>,
);
