import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { createBrowserRouter, NavLink, Outlet } from "react-router";
import { RouterProvider } from "react-router/dom";
import "./styles.css";
import { cx } from "./components/ui.tsx";
import { SessionProvider, useSession } from "./lib/session.tsx";
import { Admin } from "./pages/Admin.tsx";
import { Login } from "./pages/Login.tsx";
import { NewReport } from "./pages/NewReport.tsx";
import { ReportForm } from "./pages/ReportForm.tsx";
import { ReportPrint } from "./pages/ReportPrint.tsx";
import { ReportsList } from "./pages/ReportsList.tsx";
import { Summary } from "./pages/Summary.tsx";

function Layout() {
  const { boot, signOut } = useSession();
  const { me } = boot;
  const links = [
    { to: "/", label: "Reports", show: true, end: true },
    { to: "/new", label: "New report", show: me.role !== "accounting" },
    { to: "/review", label: "Review", show: me.role !== "staff" },
    { to: "/summary", label: "Summary", show: me.role !== "staff" },
    { to: "/admin", label: "Admin", show: me.role === "admin" },
  ].filter((l) => l.show);

  return (
    <div className="min-h-dvh">
      <header className="no-print sticky top-0 z-20 border-b border-line bg-bg/90 backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center gap-3 px-4 pt-3 sm:pt-0">
          <span className="whitespace-nowrap font-bold tracking-tight">Shift Reports</span>
          <span className="ml-auto min-w-0 truncate text-sm text-muted">
            <span className="hidden sm:inline">{me.name} · </span><span className="capitalize">{me.role}</span>
          </span>
          <button onClick={signOut} className="min-h-10 whitespace-nowrap rounded-lg px-2 text-sm font-medium text-accent hover:bg-sunken">Sign out</button>
        </div>
        <nav className="mx-auto flex max-w-7xl gap-1 overflow-x-auto px-2 pb-2 sm:pb-3" aria-label="Main">
          {links.map((l) => (
            <NavLink key={l.to} to={l.to} end={l.end}
              className={({ isActive }) => cx("whitespace-nowrap rounded-lg px-3 py-2 text-sm font-medium",
                isActive ? "bg-ink text-bg" : "text-muted hover:bg-sunken hover:text-ink")}>
              {l.label}
            </NavLink>
          ))}
        </nav>
      </header>
      <main className="mx-auto max-w-7xl px-4 py-5 pb-32 print:p-0">
        <Outlet />
      </main>
    </div>
  );
}

const router = createBrowserRouter([
  {
    element: <Layout />,
    children: [
      { path: "/", element: <ReportsList /> },
      { path: "/review", element: <ReportsList review /> },
      { path: "/new", element: <NewReport /> },
      { path: "/reports/:id", element: <ReportForm /> },
      { path: "/summary", element: <Summary /> },
      { path: "/admin", element: <Admin /> },
    ],
  },
  { path: "/reports/:id/print", element: <ReportPrint /> },
]);

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <SessionProvider login={(done) => <Login onDone={done} />}>
      <RouterProvider router={router} />
    </SessionProvider>
  </StrictMode>,
);
