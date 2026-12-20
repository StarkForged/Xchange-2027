import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import ProtectedRoute      from './ProtectedRoute'
import AdminRoute          from './AdminRoute'
import MainLayout          from '../Layouts/MainLayout'
import DashboardLayout     from '../Layouts/DashboardLayout'

import LoginPage           from '../Pages/Auth/LoginPage'
import RegisterPage        from '../Pages/Auth/RegisterPage'
import ForgotPasswordPage  from '../Pages/Auth/ForgotPasswordPage'
import HomePage            from '../Pages/Home/HomePage'
import ListingsPage        from '../Pages/listings/ListingsPage'
import CreateListingPage   from '../Pages/listings/CreateListingPage'
import ListingDetailPage   from '../Pages/listings/ListingDetailPage'
import ChatPage            from '../Pages/chat/ChatPage'
import ChatDashboard       from '../Pages/chat/ChatDashboard'

import DashboardOverview   from '../Pages/dashboard/DashboardOverview'
import MyListingsPage      from '../Pages/dashboard/MyListingsPage'
import MessagesDashboard   from '../Pages/dashboard/MessagesDashboard'
import SavedListingsPage   from '../Pages/dashboard/SavedListingsPage'
import ProfilePage         from '../Pages/dashboard/ProfilePage'
import TrustCentrePage     from '../Pages/dashboard/TrustCentrePage'
import SettingsPage        from '../Pages/dashboard/SettingsPage'
import ReviewsPage         from '../Pages/dashboard/ReviewsPage'
import MyReportsPage       from '../Pages/dashboard/MyReportsPage'
import PublicProfilePage   from '../Pages/users/PublicProfilePage'

import AdminLoginPage      from '../Pages/admin/AdminLoginPage'
import AdminLayout         from '../Pages/admin/AdminLayout'
import AdminDashboard      from '../Pages/admin/dashboard/AdminDashboard'
import UsersPage           from '../Pages/admin/users/UsersPage'
import AdminListingsPage       from '../Pages/admin/listings/ListingsPage'
import AdminListingDetailPage  from '../Pages/admin/listings/ListingDetailPage'
import AdminListingPreviewPage from '../Pages/admin/listings/ListingPreviewPage'
import AdminReportsPage        from '../Pages/admin/reports/ReportsPage'
import AdminReportDetailPage   from '../Pages/admin/reports/ReportDetailPage'
import AdminComingSoon     from '../Pages/admin/AdminComingSoon'

export default function AppRouter() {
  return (
    <BrowserRouter>
      <Routes>
        {/* Public */}
        <Route path="/login"       element={<LoginPage />} />
        <Route path="/register"    element={<RegisterPage />} />
        <Route path="/forgot-password" element={<ForgotPasswordPage />} />
        <Route path="/admin/login" element={<AdminLoginPage />} />

        <Route element={<ProtectedRoute />}>

          {/* Main marketplace layout (Navbar + full-page content) */}
          <Route element={<MainLayout />}>
            <Route path="/"                  element={<HomePage />} />
            <Route path="/listings"          element={<ListingsPage />} />
            <Route path="/listings/:id"      element={<ListingDetailPage />} />
            <Route path="/create-listing"    element={<CreateListingPage />} />
            <Route path="/chat"              element={<ChatDashboard />} />
            <Route path="/chat/:listingId"   element={<ChatPage />} />
            <Route path="/users/:userId"     element={<PublicProfilePage />} />
          </Route>

          {/* Dashboard layout (sidebar + nested pages) */}
          <Route element={<DashboardLayout />}>
            <Route path="/dashboard"           element={<DashboardOverview />} />
            <Route path="/dashboard/listings"  element={<MyListingsPage />} />
            <Route path="/dashboard/messages"  element={<MessagesDashboard />} />
            <Route path="/dashboard/saved"     element={<SavedListingsPage />} />
            <Route path="/dashboard/profile"   element={<ProfilePage />} />
            <Route path="/dashboard/trust"     element={<TrustCentrePage />} />
            <Route path="/dashboard/settings"  element={<SettingsPage />} />
            <Route path="/dashboard/reviews"   element={<ReviewsPage />} />
            <Route path="/dashboard/reports"   element={<MyReportsPage />} />
          </Route>

        </Route>

        {/* Admin — separate auth guard, no interference with buyer/seller session */}
        <Route element={<AdminRoute />}>
          <Route element={<AdminLayout />}>
            <Route path="/admin/dashboard"   element={<AdminDashboard />} />
            <Route path="/admin/users"       element={<UsersPage />} />
            <Route path="/admin/listings"    element={<AdminListingsPage />} />
            <Route path="/admin/listings/:id" element={<AdminListingDetailPage />} />
            <Route path="/admin/listings/:id/preview" element={<AdminListingPreviewPage />} />
            <Route path="/admin/reviews"     element={<AdminComingSoon />} />
            <Route path="/admin/reports"     element={<AdminReportsPage />} />
            <Route path="/admin/reports/:id" element={<AdminReportDetailPage />} />
            <Route path="/admin/categories"  element={<AdminComingSoon />} />
            <Route path="/admin/settings"    element={<AdminComingSoon />} />
            <Route path="/admin"             element={<Navigate to="/admin/dashboard" replace />} />
          </Route>
        </Route>

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  )
}
