import { lazy } from "react";

// Every page is its own chunk, so the first load only downloads the page the
// user opens. Routes.jsx and entityRoutes.js both use these same components,
// so a page loaded once renders instantly from either path.

const RELOAD_KEY = "chunk_reload_at";

// After a new deploy, an open tab may ask for an old chunk file that no longer
// exists. Retry once, then reload the page (at most once a minute) so the tab
// picks up the new build instead of showing an error screen.
export const lazyPage = (factory) =>
  lazy(() =>
    factory()
      .catch(() => new Promise((r) => setTimeout(r, 800)).then(factory))
      .catch((err) => {
        const last = Number(sessionStorage.getItem(RELOAD_KEY) || 0);
        if (Date.now() - last > 60_000) {
          sessionStorage.setItem(RELOAD_KEY, String(Date.now()));
          window.location.reload();
          return new Promise(() => {});
        }
        throw err;
      }),
  );

const loaders = {
  Dashboard: () => import("pages/dashboard"),
  DealsPage: () => import("pages/deals"),
  CallingList: () => import("pages/callingList"),
  MeetingPage: () => import("pages/meeting"),
  TaskPage: () => import("pages/tasks"),
  AccountsPage: () => import("pages/accounts"),
  ContactsPage: () => import("pages/contacts"),
  Pipeline: () => import("pages/pipeline"),
  Reports: () => import("pages/reports"),
  Activities: () => import("pages/activities"),
  Profile: () => import("pages/profile"),
  Settings: () => import("pages/settings"),
  IntegrationsPage: () => import("pages/integrations"),
  CallPage: () => import("pages/call"),
  SalesTeam: () => import("pages/sales-team"),
  Attendance: () => import("pages/attendance"),
  WorkPlace: () => import("pages/workplaceNotes"),
  Complaints: () => import("pages/complaints"),
  KnowledgeBase: () => import("pages/knowledgeBase"),
  Login: () => import("pages/login"),
};

export const Dashboard = lazyPage(loaders.Dashboard);
export const DealsPage = lazyPage(loaders.DealsPage);
export const CallingList = lazyPage(loaders.CallingList);
export const MeetingPage = lazyPage(loaders.MeetingPage);
export const TaskPage = lazyPage(loaders.TaskPage);
export const AccountsPage = lazyPage(loaders.AccountsPage);
export const ContactsPage = lazyPage(loaders.ContactsPage);
export const Pipeline = lazyPage(loaders.Pipeline);
export const Reports = lazyPage(loaders.Reports);
export const Activities = lazyPage(loaders.Activities);
export const Profile = lazyPage(loaders.Profile);
export const Settings = lazyPage(loaders.Settings);
export const IntegrationsPage = lazyPage(loaders.IntegrationsPage);
export const CallPage = lazyPage(loaders.CallPage);
export const SalesTeam = lazyPage(loaders.SalesTeam);
export const Attendance = lazyPage(loaders.Attendance);
export const WorkPlace = lazyPage(loaders.WorkPlace);
export const Complaints = lazyPage(loaders.Complaints);
export const KnowledgeBase = lazyPage(loaders.KnowledgeBase);
export const Login = lazyPage(loaders.Login);
// Not in `loaders`, so it is never preloaded: the games cost nothing until
// someone opens them.
export const Playtime = lazyPage(() => import("pages/playtime"));

// Once the first page has rendered, fetch the other pages in the background
// (one at a time, when the browser is idle) so moving between pages stays as
// instant as before. Skipped on data-saver connections.
let preloadStarted = false;
export const preloadPages = () => {
  if (preloadStarted || typeof window === "undefined") return;
  preloadStarted = true;
  if (navigator.connection?.saveData) return;

  const idle =
    window.requestIdleCallback || ((cb) => setTimeout(cb, 200));
  const queue = Object.values(loaders);
  const next = () => {
    const load = queue.shift();
    if (!load) return;
    load()
      .catch(() => {})
      .finally(() => idle(next, { timeout: 3000 }));
  };
  setTimeout(() => idle(next, { timeout: 3000 }), 2500);
};
