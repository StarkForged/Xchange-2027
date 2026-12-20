import { Navigate, Outlet } from 'react-router-dom'
import useAdminStore from '../Store/adminAuth.Store'

export default function AdminRoute() {
  const { isAuthenticated } = useAdminStore()
  return isAuthenticated ? <Outlet /> : <Navigate to="/admin/login" replace />
}
