import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { RouterProvider, createBrowserRouter } from "react-router";
import { LandingPage } from "./landing/LandingPage";
import "./index.css";

const router = createBrowserRouter([
  { path: "/", element: <LandingPage /> },
  {
    path: "/app",
    lazy: () => import("./app/AppShell").then((m) => ({ Component: m.AppShell })),
    children: [
      { index: true, lazy: () => import("./app/HomePage").then((m) => ({ Component: m.HomePage })) },
      { path: "mummy", lazy: () => import("./app/MummyPage").then((m) => ({ Component: m.MummyPage })) },
      { path: "call", lazy: () => import("./app/CallPage").then((m) => ({ Component: m.CallPage })) },
      { path: "reminders", lazy: () => import("./app/RemindersPage").then((m) => ({ Component: m.RemindersPage })) },
      { path: "history", lazy: () => import("./app/HistoryPage").then((m) => ({ Component: m.HistoryPage })) },
      { path: "note/:id", lazy: () => import("./app/NotePage").then((m) => ({ Component: m.NotePage })) },
      { path: "plan", lazy: () => import("./app/PlanPage").then((m) => ({ Component: m.PlanPage })) },
      { path: "settings", lazy: () => import("./app/SettingsPage").then((m) => ({ Component: m.SettingsPage })) },
      { path: "admin", lazy: () => import("./app/AdminPage").then((m) => ({ Component: m.AdminPage })) },
    ],
  },
  { path: "/docs", lazy: () => import("./pages/DocsPage").then((m) => ({ Component: m.DocsPage })) },
  { path: "/m/:token", lazy: () => import("./mummy/MummySetup").then((m) => ({ Component: m.MummySetup })) },
  { path: "/spike/ws", lazy: () => import("./pages/SpikeWsPage").then((m) => ({ Component: m.SpikeWsPage })) },
  { path: "*", lazy: () => import("./pages/NotFound").then((m) => ({ Component: m.NotFound })) },
]);

const rootElement = document.getElementById("root");
if (!rootElement) throw new Error("Missing #root element in index.html");

createRoot(rootElement).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>,
);
