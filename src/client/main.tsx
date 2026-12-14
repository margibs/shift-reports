import { ChartBar, Files, GasPump, GearSix, ListChecks, PlusCircle, SignOut } from "@phosphor-icons/react";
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

function Brand({ className }: { className?: string }) {
  return (
    <span className={cx("flex items-center gap-2.5", className)}>
      <span aria-hidden className="grid size-8 shrink-0 place-items-center rounded-lg bg-cta text-on-cta"><GasPump size={18} weight="bold" /></span>
      <span className="whitespace-nowrap font-semibold tracking-tight">Shift Reports</span>
    </span>
  );
}

function Layout() {
  const { boot, signOut } = useSession();
  const { me } = boot;
  const links = [
    { to: "/", label: "Reports", icon: Files, show: true, end: true },
    { to: "/new", label: "New report", icon: PlusCircle, show: me.role !== "accounting" },
    { to: "/review", label: "Review", icon: ListChecks, show: me.role !== "staff" },
    { to: "/summary", label: "Summary", icon: ChartBar, show: me.role !== "staff" },
    { to: "/admin", label: "Admin", icon: GearSix, show: me.role === "admin" },
  ].filter((l) => l.show);

  return (
    <div className="min-h-dvh lg:pl-56">
      {/* Desktop: fixed sidebar */}
      <aside className="no-print fixed inset-y-0 left-0 z-30 hidden w-56 flex-col bg-brand text-on-brand lg:flex">
        <Brand className="h-16 px-5" />
        <nav className="flex-1 space-y-0.5 px-3 py-2" aria-label="Main">
          {links.map((l) => (
            <NavLink key={l.to} to={l.to} end={l.end}
              className={({ isActive }) => cx("relative flex min-h-11 items-center gap-3 rounded-lg px-3 text-sm font-medium transition-colors duration-200",
                isActive ? "bg-white/10 text-on-brand before:absolute before:inset-y-2 before:left-0 before:w-0.5 before:rounded-full before:bg-cta" : "text-brand-muted hover:bg-white/5 hover:text-on-brand")}>
              {({ isActive }) => <><l.icon aria-hidden size={20} weight={isActive ? "fill" : "regular"} />{l.label}</>}
            </NavLink>
          ))}
        </nav>
        <div className="border-t border-white/10 p-3">
          <div className="flex items-center gap-3 px-2 py-2">
            <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-full bg-white/10 text-sm font-semibold">{me.name.slice(0, 1)}</span>
            <span className="min-w-0 leading-tight">
              <span className="block truncate text-sm font-medium">{me.name}</span>
              <span className="block text-xs capitalize text-brand-muted">{me.role}</span>
            </span>
          </div>
          <button onClick={signOut} className="flex min-h-11 w-full cursor-pointer items-center gap-3 rounded-lg px-3 text-sm font-medium text-brand-muted transition-colors duration-200 hover:bg-white/5 hover:text-on-brand">
            <SignOut aria-hidden size={20} /> Sign out
          </button>
        </div>
      </aside>

      {/* Phone and tablet: top bar + scrolling tabs */}
      <header className="no-print sticky top-0 z-20 lg:hidden">
        <div className="flex h-14 items-center gap-3 bg-brand px-4 text-on-brand">
          <Brand />
          <span className="ml-auto min-w-0 truncate text-sm text-brand-muted">
            <span className="hidden sm:inline">{me.name} · </span><span className="capitalize">{me.role}</span>
          </span>
          <button onClick={signOut} aria-label="Sign out" className="grid size-11 shrink-0 cursor-pointer place-items-center rounded-lg text-brand-muted hover:bg-white/10 hover:text-on-brand">
            <SignOut aria-hidden size={22} />
          </button>
        </div>
        <nav className="flex gap-1 overflow-x-auto border-b border-line bg-surface/95 px-2 py-2 backdrop-blur" aria-label="Main">
          {links.map((l) => (
            <NavLink key={l.to} to={l.to} end={l.end}
              className={({ isActive }) => cx("flex min-h-10 items-center gap-1.5 whitespace-nowrap rounded-lg px-3 text-sm font-medium",
                isActive ? "bg-accent-soft text-accent" : "text-muted hover:bg-sunken hover:text-ink")}>
              {({ isActive }) => <><l.icon aria-hidden size={18} weight={isActive ? "fill" : "regular"} />{l.label}</>}
            </NavLink>
          ))}
        </nav>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-5 pb-32 sm:px-6 lg:py-8 print:p-0">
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
