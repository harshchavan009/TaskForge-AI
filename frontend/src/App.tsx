import React, { Suspense, lazy } from "react";
import { BrowserRouter, Navigate, Route, Routes, useLocation } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ApiError } from "./lib/api";
import { AuthProvider, useAuth } from "./lib/auth";
import { StreamStatusProvider } from "./lib/stream";
import { ThemeProvider } from "./lib/theme";
import { PreferencesProvider } from "./lib/preferences";
import { ErrorBoundary, Skeleton, ToastProvider } from "./components/ui";
import { MarketingPage } from "./pages/MarketingPage";

const AppShell = lazy(() =>
  import("./components/layout/AppShell").then((m) => ({ default: m.AppShell })),
);
const DocsPage = lazy(() =>
  import("./pages/DocsPage").then((m) => ({ default: m.DocsPage })),
);
const PrivacyPage = lazy(() =>
  import("./pages/PrivacyPage").then((m) => ({ default: m.PrivacyPage })),
);
const TermsPage = lazy(() =>
  import("./pages/TermsPage").then((m) => ({ default: m.TermsPage })),
);
const LoginPage = lazy(() =>
  import("./pages/LoginPage").then((m) => ({ default: m.LoginPage })),
);
const OverviewPage = lazy(() =>
  import("./pages/OverviewPage").then((m) => ({ default: m.OverviewPage })),
);
const RepositoriesPage = lazy(() =>
  import("./pages/RepositoriesPage").then((m) => ({ default: m.RepositoriesPage })),
);
const ExplorerPage = lazy(() =>
  import("./pages/ExplorerPage").then((m) => ({ default: m.ExplorerPage })),
);
const TaskStudioPage = lazy(() =>
  import("./pages/TaskStudioPage").then((m) => ({ default: m.TaskStudioPage })),
);
const TaskSetsPage = lazy(() =>
  import("./pages/TaskSetsPage").then((m) => ({ default: m.TaskSetsPage })),
);
const SubmissionKitPage = lazy(() =>
  import("./pages/SubmissionKitPage").then((m) => ({ default: m.SubmissionKitPage })),
);
const ImplementationPage = lazy(() =>
  import("./pages/ImplementationPage").then((m) => ({ default: m.ImplementationPage })),
);
const ValidationPage = lazy(() =>
  import("./pages/ValidationPage").then((m) => ({ default: m.ValidationPage })),
);
const ExportPage = lazy(() =>
  import("./pages/ExportPage").then((m) => ({ default: m.ExportPage })),
);
const WorkflowStudioPage = lazy(() =>
  import("./pages/WorkflowStudioPage").then((m) => ({ default: m.WorkflowStudioPage })),
);
const BenchmarkPage = lazy(() =>
  import("./pages/BenchmarkPage").then((m) => ({ default: m.BenchmarkPage })),
);
const SettingsPage = lazy(() =>
  import("./pages/SettingsPage").then((m) => ({ default: m.SettingsPage })),
);
const NotFoundPage = lazy(() =>
  import("./pages/NotFoundPage").then((m) => ({ default: m.NotFoundPage })),
);

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: (failureCount, error) => {
        if (error instanceof ApiError && [401, 403, 404, 422].includes(error.status)) {
          return false;
        }
        return failureCount < 1;
      },
      refetchOnWindowFocus: true,
      refetchOnReconnect: true,
    },
  },
});

function RouteFallback() {
  return (
    <div className="flex min-h-[60vh] items-center justify-center bg-canvas p-6">
      <div className="w-full max-w-md space-y-3">
        <Skeleton className="h-6 w-44" />
        <Skeleton className="h-24 w-full" />
      </div>
    </div>
  );
}

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { user, loading, sessionNotice } = useAuth();
  const location = useLocation();

  if (loading) {
    return <RouteFallback />;
  }
  if (!user) {
    const target = `${location.pathname}${location.search}`;
    const redirectParam = encodeURIComponent(target);
    const reasonParam = sessionNotice ? "&reason=expired" : "";
    return <Navigate to={`/login?redirect=${redirectParam}${reasonParam}`} replace />;
  }
  return <>{children}</>;
}

export function App() {
  return (
    <ThemeProvider>
      <PreferencesProvider>
        <QueryClientProvider client={queryClient}>
          <ToastProvider>
            <StreamStatusProvider>
              <AuthProvider>
                <BrowserRouter>
                  <ErrorBoundary>
                    <Suspense fallback={<RouteFallback />}>
                      <Routes>
                        <Route path="/" element={<MarketingPage />} />
                        <Route path="/docs" element={<DocsPage />} />
                        <Route path="/privacy" element={<PrivacyPage />} />
                        <Route path="/terms" element={<TermsPage />} />
                        <Route path="/login" element={<LoginPage />} />
                        <Route
                          path="/app"
                          element={
                            <ProtectedRoute>
                              <AppShell />
                            </ProtectedRoute>
                          }
                        >
                          <Route index element={<OverviewPage />} />
                          <Route path="repositories" element={<RepositoriesPage />} />
                          <Route path="explorer" element={<ExplorerPage />} />
                          <Route path="explorer/:repositoryId" element={<ExplorerPage />} />
                          <Route path="task-sets" element={<TaskSetsPage />} />
                          <Route path="tasks" element={<TaskStudioPage />} />
                          <Route path="workflows" element={<WorkflowStudioPage />} />
                          <Route path="implementations" element={<ImplementationPage />} />
                          <Route path="implementations/:taskId" element={<ImplementationPage />} />
                          <Route path="validations" element={<ValidationPage />} />
                          <Route path="validations/:taskId" element={<ValidationPage />} />
                          <Route path="exports" element={<ExportPage />} />
                          <Route path="exports/:taskId" element={<ExportPage />} />
                          <Route path="submission-kit" element={<SubmissionKitPage />} />
                          <Route path="benchmarks" element={<BenchmarkPage />} />
                          <Route path="settings" element={<SettingsPage />} />
                        </Route>
                        <Route path="*" element={<NotFoundPage />} />
                      </Routes>
                    </Suspense>
                  </ErrorBoundary>
                </BrowserRouter>
              </AuthProvider>
            </StreamStatusProvider>
          </ToastProvider>
        </QueryClientProvider>
      </PreferencesProvider>
    </ThemeProvider>
  );
}

export default App;
