import React from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AuthProvider, useAuth } from "./lib/auth";
import { ThemeProvider } from "./lib/theme";
import { AppShell } from "./components/layout/AppShell";
import { MarketingPage } from "./pages/MarketingPage";
import { DocsPage } from "./pages/DocsPage";
import { PrivacyPage } from "./pages/PrivacyPage";
import { TermsPage } from "./pages/TermsPage";
import { LoginPage } from "./pages/LoginPage";
import { OverviewPage } from "./pages/OverviewPage";
import { RepositoriesPage } from "./pages/RepositoriesPage";
import { ExplorerPage } from "./pages/ExplorerPage";
import { TaskStudioPage } from "./pages/TaskStudioPage";
import { ImplementationPage } from "./pages/ImplementationPage";
import { ValidationPage } from "./pages/ValidationPage";
import { ExportPage } from "./pages/ExportPage";
import { WorkflowStudioPage } from "./pages/WorkflowStudioPage";
import { BenchmarkPage } from "./pages/BenchmarkPage";
import { Skeleton } from "./components/ui/EmptyState";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-canvas p-6">
        <Skeleton className="h-10 w-48" />
      </div>
    );
  }
  if (!user) {
    return <Navigate to="/login" replace />;
  }
  return <>{children}</>;
}

export function App() {
  return (
    <ThemeProvider>
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <BrowserRouter>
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
                <Route path="tasks" element={<TaskStudioPage />} />
                <Route path="workflows" element={<WorkflowStudioPage />} />
                <Route path="implementations" element={<ImplementationPage />} />
                <Route path="implementations/:taskId" element={<ImplementationPage />} />
                <Route path="validations" element={<ValidationPage />} />
                <Route path="validations/:taskId" element={<ValidationPage />} />
                <Route path="exports" element={<ExportPage />} />
                <Route path="exports/:taskId" element={<ExportPage />} />
                <Route path="benchmarks" element={<BenchmarkPage />} />
              </Route>
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </BrowserRouter>
        </AuthProvider>
      </QueryClientProvider>
    </ThemeProvider>
  );
}

export default App;
