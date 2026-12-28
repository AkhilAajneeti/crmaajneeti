import React, { Suspense, useEffect } from "react";
import { BrowserRouter, Routes as RouterRoutes, Route } from "react-router-dom";
import ScrollToTop from "components/ScrollToTop";
import MeetingReminders from "components/meetingReminders/MeetingReminders";
import FollowUpReminders from "components/followUpReminders/FollowUpReminders";
import OverdueReminder from "components/followUpReminders/OverdueReminder";
import ErrorBoundary from "components/ErrorBoundary";
import NotFound from "pages/NotFound";
import ProtectedRoute from "routes/ProtectedRoute";
import EntityRouter from "routes/EntityRouter";
import RouteFallback from "routes/RouteFallback";
// Pages load on demand, each in its own chunk (see routes/lazyPages.js).
import {
  Settings,
  IntegrationsPage,
  DealsPage,
  ContactsPage,
  AccountsPage,
  Dashboard,
  Reports,
  Activities,
  Profile,
  Login,
  CallingList,
  TaskPage,
  MeetingPage,
  CallPage,
  Pipeline,
  SalesTeam,
  Attendance,
  WorkPlace,
  Complaints,
  KnowledgeBase,
  Playtime,
  preloadPages,
} from "routes/lazyPages";

const LoginPage = Login;

const Routes = () => {
  useEffect(() => {
    preloadPages();
  }, []);

  return (
    <BrowserRouter>
      <ErrorBoundary>
        <ScrollToTop />
        {/* Reminder pop-ups on every page once signed in, top right under
            the header, stacked so they never overlap: follow-ups (assigned
            rep, not admins) first, then the overdue ones, then meetings. */}
        <div className="pointer-events-none fixed right-3 top-20 z-[1000] flex flex-col items-end gap-3 sm:right-5">
          <FollowUpReminders />
          <OverdueReminder />
          <MeetingReminders />
        </div>
        <Suspense fallback={<RouteFallback />}>
        <RouterRoutes>
          {/* Define your route here */}
          <Route path="/login" element={<Login />} />
          <Route
            path="/"
            element={
              <ProtectedRoute>
                <Dashboard />
              </ProtectedRoute>
            }
          />
          <Route
            path="/settings"
            element={
              <ProtectedRoute permission="userPermission">
                <Settings />
              </ProtectedRoute>
            }
          />
          <Route
            path="/integrations"
            element={
              <ProtectedRoute>
                <IntegrationsPage />
              </ProtectedRoute>
            }
          />

          {/* Calling List reads and writes Leads, so it is gated on the
              same entity permission — a user who cannot see leads must not
              reach them through the queue either. */}
          <Route
            path="/calling-list"
            element={
              <ProtectedRoute entity="Lead">
                <CallingList />
              </ProtectedRoute>
            }
          />

          <Route
            path="/leads"
            element={
              <ProtectedRoute entity="Lead">
                <DealsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/sales-team"
            element={
              <ProtectedRoute entity="Lead">
                <SalesTeam />
              </ProtectedRoute>
            }
          />

          <Route path="/login" element={<LoginPage />} />
          <Route
            path="/accounts"
            element={
              <ProtectedRoute entity="Account">
                <AccountsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/dashboard"
            element={
              <ProtectedRoute>
                <Dashboard />
              </ProtectedRoute>
            }
          />
          <Route
            path="/tasks"
            element={
              <ProtectedRoute entity="Task">
                <TaskPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/reports"
            element={
              <ProtectedRoute>
                <Reports />
              </ProtectedRoute>
            }
          />
          <Route
            path="/activities"
            element={
              <ProtectedRoute>
                <Activities />
              </ProtectedRoute>
            }
          />
          <Route
            path="/profile"
            element={
              <ProtectedRoute>
                <Profile />
              </ProtectedRoute>
            }
          />
          <Route
            path="/meeting"
            element={
              <ProtectedRoute entity="Meeting">
                <MeetingPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/contacts"
            element={
              <ProtectedRoute entity="Contact">
                <ContactsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/call"
            element={
              <ProtectedRoute>
                <CallPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/pipeline"
            element={
              <ProtectedRoute entity="Lead">
                <Pipeline />
              </ProtectedRoute>
            }
          />
          <Route
            path="/attendance"
            element={
              <ProtectedRoute entity="CAttendanceRequest">
                <Attendance />
              </ProtectedRoute>
            }
          />
          <Route
            path="/profile"
            element={
              <ProtectedRoute>
                <Pipeline />
              </ProtectedRoute>
            }
          />
          <Route
            path="/workplace"
            element={
              <ProtectedRoute entity="CWorkplaceNotes">
                <WorkPlace />
              </ProtectedRoute>
            }
          />
          <Route
            path="/complaints"
            element={
              <ProtectedRoute entity="Case">
                <Complaints />
              </ProtectedRoute>
            }
          />
          <Route
            path="/knowledge-base"
            element={
              <ProtectedRoute entity="KnowledgeBaseArticle">
                <KnowledgeBase />
              </ProtectedRoute>
            }
          />
          {/* Short break games. No CRM data, so any signed-in user may open it. */}
          <Route
            path="/playtime"
            element={
              <ProtectedRoute>
                <Playtime />
              </ProtectedRoute>
            }
          />
          {/* EspoCRM-style deep links: /<EntityName>/<action>[/:id] */}
          <Route
            path="/:entity/:action/:id"
            element={
              <ProtectedRoute>
                <EntityRouter />
              </ProtectedRoute>
            }
          />
          <Route
            path="/:entity/:action"
            element={
              <ProtectedRoute>
                <EntityRouter />
              </ProtectedRoute>
            }
          />
          <Route path="*" element={<NotFound />} />
        </RouterRoutes>
        </Suspense>
      </ErrorBoundary>
    </BrowserRouter>
  );
};

export default Routes;
