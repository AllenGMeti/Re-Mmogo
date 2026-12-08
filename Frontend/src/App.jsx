import React from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import AppLayout from "./components/layout/AppLayout";
import ProtectedRoute from "./components/routing/ProtectedRoute";
import ContributionPage from "./pages/ContributionPage";
import DashboardPage from "./pages/DashboardPage";
import GroupPage from "./pages/GroupPage";
import HomePage from "./pages/HomePage";
import LoanPage from "./pages/LoanPage";
import LoginPage from "./pages/LoginPage";
import MemberPage from "./pages/MemberPage";
import NotFoundPage from "./pages/NotFoundPage";
import ProfilePage from "./pages/ProfilePage";
import RegisterPage from "./pages/RegisterPage";
import ReportsPage from "./pages/ReportsPage";

function protectedPage(page) {
  return (
    <ProtectedRoute>
      <AppLayout>{page}</AppLayout>
    </ProtectedRoute>
  );
}

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<HomePage />} />
      <Route path="/login" element={<LoginPage />} />
      <Route path="/register" element={<RegisterPage />} />
      <Route path="/dashboard" element={protectedPage(<DashboardPage />)} />
      <Route path="/groups" element={protectedPage(<GroupPage />)} />
      <Route path="/members" element={protectedPage(<MemberPage />)} />
      <Route path="/contributions" element={protectedPage(<ContributionPage />)} />
      <Route path="/loans" element={protectedPage(<LoanPage />)} />
      <Route path="/reports" element={protectedPage(<ReportsPage />)} />
      <Route path="/profile" element={protectedPage(<ProfilePage />)} />
      <Route path="/home" element={<Navigate to="/" replace />} />
      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  );
}
