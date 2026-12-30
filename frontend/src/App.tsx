import { lazy, Suspense, useEffect } from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'
import Dashboard from './components/Dashboard'
import Layout from './components/Layout'
import LoginPage from './core/auth/LoginPage'
import ProtectedRoute from './core/auth/ProtectedRoute'
import { AuthProvider } from './core/auth/AuthContext'
import ModulesPage from './modules/ModulesPage'
import SettingsPage from './pages/SettingsPage'
import AccountPage from './pages/AccountPage'
import AuditLogPage from './pages/AuditLogPage'
import TimelinePage from './modules/TimelinePage'
import { useAuth } from './core/auth/AuthContext'
import { applyTheme, readTheme } from './core/theme'

const ConstellationPage = lazy(() => import('./pages/ConstellationPage'))

function AppRoutes() {
  const { user } = useAuth()
  useEffect(() => {
    const update = () => applyTheme(user ? readTheme(user.id) : { mode: 'dark', background: '#11131a', accent: '#818cf8' })
    update()
    window.addEventListener('lifehub-theme-change', update)
    return () => window.removeEventListener('lifehub-theme-change', update)
  }, [user?.id])

  return <Routes>
    <Route path="/login" element={<LoginPage />} />
    <Route path="/" element={<ProtectedRoute><Layout><Dashboard /></Layout></ProtectedRoute>} />
    <Route path="/account" element={<ProtectedRoute><Layout><AccountPage /></Layout></ProtectedRoute>} />
    <Route path="/settings" element={<ProtectedRoute><Layout><SettingsPage /></Layout></ProtectedRoute>} />
    <Route path="/administration" element={<ProtectedRoute><Layout><SettingsPage section="administration" /></Layout></ProtectedRoute>} />
    <Route path="/admin/audit" element={<ProtectedRoute><Layout><AuditLogPage /></Layout></ProtectedRoute>} />
    <Route path="/timeline" element={<ProtectedRoute><Layout><TimelinePage /></Layout></ProtectedRoute>} />
    <Route path="/constellation" element={<ProtectedRoute><Layout><Suspense fallback={<p className="text-sm text-zinc-500">Caricamento 3D…</p>}><ConstellationPage /></Suspense></Layout></ProtectedRoute>} />
    <Route path="/modules/:module" element={<ProtectedRoute><Layout><ModulesPage /></Layout></ProtectedRoute>} />
    <Route path="*" element={<Navigate to="/" replace />} />
  </Routes>
}

export default function App() {
  return (
    <AuthProvider>
      <AppRoutes />
    </AuthProvider>
  )
}
