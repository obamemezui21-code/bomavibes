import { lazy, Suspense, useEffect, useState } from 'react'
import { Outlet, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import { doc, onSnapshot } from 'firebase/firestore'
import SplashScreen from './components/SplashScreen.jsx'
import CookieBanner from './components/CookieBanner.jsx'
import UpdatePrompt from './components/UpdatePrompt.jsx'
import AppLayout from './layouts/AppLayout.jsx'
import AdminLayout from './layouts/AdminLayout.jsx'
import RequireAuth from './components/RequireAuth.jsx'
import RequireAdmin from './components/RequireAdmin.jsx'
import RequireSuperAdmin from './components/RequireSuperAdmin.jsx'
import RequireRole from './components/RequireRole.jsx'
import { hasAdminAccess, hasContentAccess, hasFullAdminAccess, hasModerationAccess } from './lib/roles.js'
import { FeedProvider } from './context/FeedContext.jsx'
import { useAuth } from './context/AuthContext.jsx'
import { db } from './firebase/config.js'
import { FullPageSpinner } from './components/ui/Spinner.jsx'

// Every page used to be imported eagerly, so a single visitor downloaded
// Landing's marketing sections, Chat, Settings, every legal page etc. in one
// ~1.6MB bundle regardless of which page they actually opened. Lazy-loading
// per route lets Vite split each page into its own chunk, fetched only when
// that route is actually visited.
const Landing = lazy(() => import('./pages/Landing.jsx'))
const Events = lazy(() => import('./pages/Events.jsx'))
const PrivacyPolicy = lazy(() => import('./pages/PrivacyPolicy.jsx'))
const CookiePolicy = lazy(() => import('./pages/CookiePolicy.jsx'))
const Terms = lazy(() => import('./pages/Terms.jsx'))
const LegalNotice = lazy(() => import('./pages/LegalNotice.jsx'))
const Safety = lazy(() => import('./pages/Safety.jsx'))
const Pricing = lazy(() => import('./pages/Pricing.jsx'))
const Welcome = lazy(() => import('./pages/Welcome.jsx'))
const Login = lazy(() => import('./pages/Login.jsx'))
const Signup = lazy(() => import('./pages/Signup.jsx'))
const VerifyEmail = lazy(() => import('./pages/VerifyEmail.jsx'))
const AuthAction = lazy(() => import('./pages/AuthAction.jsx'))
const Discover = lazy(() => import('./pages/Discover.jsx'))
const Feed = lazy(() => import('./pages/Feed.jsx'))
const PostDetail = lazy(() => import('./pages/PostDetail.jsx'))
const Matches = lazy(() => import('./pages/Matches.jsx'))
const LikesYou = lazy(() => import('./pages/LikesYou.jsx'))
const CrushTime = lazy(() => import('./pages/CrushTime.jsx'))
const LiveRoom = lazy(() => import('./pages/LiveRoom.jsx'))
const GuestGames = lazy(() => import('./pages/GuestGames.jsx'))
const Announcements = lazy(() => import('./pages/Announcements.jsx'))
const Notifications = lazy(() => import('./pages/Notifications.jsx'))
const Chat = lazy(() => import('./pages/Chat.jsx'))
const Profile = lazy(() => import('./pages/Profile.jsx'))
const Settings = lazy(() => import('./pages/Settings.jsx'))
const Support = lazy(() => import('./pages/Support.jsx'))
const Onboarding = lazy(() => import('./pages/Onboarding.jsx'))
const VerifyIdentity = lazy(() => import('./pages/VerifyIdentity.jsx'))
const EventsHub = lazy(() => import('./pages/EventsHub.jsx'))
const MyTickets = lazy(() => import('./pages/MyTickets.jsx'))
const Venues = lazy(() => import('./pages/Venues.jsx'))
const StudioIA = lazy(() => import('./pages/StudioIA.jsx'))
const CvBuilder = lazy(() => import('./pages/CvBuilder.jsx'))
const EduCheck = lazy(() => import('./pages/EduCheck.jsx'))
const SchoolAttendance = lazy(() => import('./pages/SchoolAttendance.jsx'))
const Cine = lazy(() => import('./pages/Cine.jsx'))
const Ngori = lazy(() => import('./pages/Ngori.jsx'))
const NgoriRun = lazy(() => import('./pages/NgoriRun.jsx'))
const MotoBoma = lazy(() => import('./pages/MotoBoma.jsx'))
const CommandoOkoume = lazy(() => import('./pages/CommandoOkoume.jsx'))
const OeilDePanthere = lazy(() => import('./pages/OeilDePanthere.jsx'))
const EscadrilleOgooue = lazy(() => import('./pages/EscadrilleOgooue.jsx'))
const PerlesPunu = lazy(() => import('./pages/PerlesPunu.jsx'))
const FlecheEbene = lazy(() => import('./pages/FlecheEbene.jsx'))
const ChantierBoma = lazy(() => import('./pages/ChantierBoma.jsx'))
const MotDuJour = lazy(() => import('./pages/MotDuJour.jsx'))
const VibeCheck = lazy(() => import('./pages/VibeCheck.jsx'))
const Games = lazy(() => import('./pages/Games.jsx'))
const FiscalChallenge = lazy(() => import('./pages/FiscalChallenge.jsx'))
const AdminMusic = lazy(() => import('./pages/AdminMusic.jsx'))
const AdminOverview = lazy(() => import('./pages/AdminOverview.jsx'))
const AdminReports = lazy(() => import('./pages/AdminReports.jsx'))
const AdminVerifications = lazy(() => import('./pages/AdminVerifications.jsx'))
const AdminPhotoReviews = lazy(() => import('./pages/AdminPhotoReviews.jsx'))
const AdminUsers = lazy(() => import('./pages/AdminUsers.jsx'))
const AdminUsersDirectory = lazy(() => import('./pages/AdminUsersDirectory.jsx'))
const AdminLogs = lazy(() => import('./pages/AdminLogs.jsx'))
const AdminPayments = lazy(() => import('./pages/AdminPayments.jsx'))
const AdminContent = lazy(() => import('./pages/AdminContent.jsx'))
const AdminFiscalChallenge = lazy(() => import('./pages/AdminFiscalChallenge.jsx'))
const AdminNotifications = lazy(() => import('./pages/AdminNotifications.jsx'))
const AdminAiPartners = lazy(() => import('./pages/AdminAiPartners.jsx'))
const AdminMedia = lazy(() => import('./pages/AdminMedia.jsx'))
const AdminSettings = lazy(() => import('./pages/AdminSettings.jsx'))
const Maintenance = lazy(() => import('./pages/Maintenance.jsx'))

const SPLASH_KEY = 'bomavibes-splash-seen'

// Once per visit: a reload shouldn't sit through it again.
function splashAlreadySeen() {
  try {
    return sessionStorage.getItem(SPLASH_KEY) === '1'
  } catch {
    return false
  }
}

function rememberSplash() {
  try {
    sessionStorage.setItem(SPLASH_KEY, '1')
  } catch {
    // Private window: it simply shows again next time.
  }
}

function App() {
  const [showSplash, setShowSplash] = useState(() => !splashAlreadySeen())
  const [maintenanceMode, setMaintenanceMode] = useState(false)
  const navigate = useNavigate()
  const location = useLocation()
  const { profile } = useAuth()

  // Bridges the service worker's notificationclick handler (see
  // firebase-messaging-sw.js): when a tab is already open, it focuses that
  // tab and posts the destination here instead of forcing a full reload.
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return undefined
    function handleMessage(event) {
      if (event.data?.type === 'notification-click' && event.data.url) {
        navigate(event.data.url)
      }
    }
    navigator.serviceWorker.addEventListener('message', handleMessage)
    return () => navigator.serviceWorker.removeEventListener('message', handleMessage)
  }, [navigate])

  // Public read (see firestore.rules: settings/general is readable signed
  // out too) so a maintenance visitor who isn't logged in yet still gets
  // gated — this has to work before we know who, if anyone, is signed in.
  useEffect(() => {
    const unsubscribe = onSnapshot(
      doc(db, 'settings', 'general'),
      (snap) => setMaintenanceMode(!!snap.data()?.maintenanceMode),
      () => setMaintenanceMode(false),
    )
    return unsubscribe
  }, [])

  // An Admin/Super Admin/Moderator/Editor can still reach /login (to sign
  // in) and everything under /admin (to turn maintenance back off) while
  // it's active; everyone else — including already-authenticated regular
  // users — sees the maintenance page for every other route.
  const bypassesMaintenance = hasAdminAccess(profile?.role) || location.pathname === '/login' || location.pathname.startsWith('/admin')
  const showMaintenance = maintenanceMode && !bypassesMaintenance

  return (
    <>
      {showSplash && (
        <SplashScreen
          onFinish={() => {
            rememberSplash()
            setShowSplash(false)
          }}
        />
      )}
      {!showSplash && <CookieBanner />}
      {!showSplash && <UpdatePrompt />}
      <Suspense fallback={<FullPageSpinner />}>
        {showMaintenance ? (
          <Maintenance />
        ) : (
        <Routes>
          <Route path="/" element={<Landing />} />
          <Route path="/evenements" element={<Events />} />
          <Route path="/jouer" element={<GuestGames />} />
          <Route path="/confidentialite" element={<PrivacyPolicy />} />
          <Route path="/cookies" element={<CookiePolicy />} />
          <Route path="/conditions" element={<Terms />} />
          <Route path="/mentions-legales" element={<LegalNotice />} />
          <Route path="/securite" element={<Safety />} />
          <Route path="/tarifs" element={<Pricing />} />
          <Route path="/welcome" element={<Welcome />} />
          <Route path="/ecole" element={<SchoolAttendance />} />
          <Route path="/login" element={<Login />} />
          <Route path="/signup" element={<Signup />} />
          <Route path="/auth/action" element={<AuthAction />} />
          <Route
            path="/verify-email"
            element={
              <RequireAuth requireVerified={false}>
                <VerifyEmail />
              </RequireAuth>
            }
          />
          <Route
            path="/onboarding"
            element={
              <RequireAuth>
                <Onboarding />
              </RequireAuth>
            }
          />

          <Route
            path="/verification"
            element={
              <RequireAuth requireOnboarded>
                <VerifyIdentity />
              </RequireAuth>
            }
          />

          <Route
            element={
              <RequireAuth requireOnboarded requireIdentity requireHdPhotos>
                <AppLayout />
              </RequireAuth>
            }
          >
            <Route path="/discover" element={<Discover />} />
            <Route
              element={
                <FeedProvider>
                  <Outlet />
                </FeedProvider>
              }
            >
              <Route path="/feed" element={<Feed />} />
              <Route path="/feed/:postId" element={<PostDetail />} />
            </Route>
            <Route path="/matches" element={<Matches />} />
            <Route path="/events" element={<EventsHub />} />
            <Route path="/events/mine" element={<MyTickets />} />
            <Route path="/coins-chics" element={<Venues />} />
            <Route path="/studio-ia" element={<StudioIA />} />
            <Route path="/cv" element={<CvBuilder />} />
            <Route path="/edu-check" element={<EduCheck />} />
            <Route path="/cine" element={<Cine />} />
            <Route path="/likes" element={<LikesYou />} />
            <Route path="/crush-time" element={<CrushTime />} />
            <Route path="/lives/:liveId" element={<LiveRoom />} />
            <Route path="/ngori" element={<Ngori />} />
            <Route path="/jeux" element={<Games />} />
            <Route path="/defi-fiscal" element={<FiscalChallenge />} />
            <Route path="/ngori-run" element={<NgoriRun />} />
            <Route path="/moto-boma" element={<MotoBoma />} />
            <Route path="/commando-okoume" element={<CommandoOkoume />} />
            <Route path="/oeil-de-panthere" element={<OeilDePanthere />} />
            <Route path="/escadrille-ogooue" element={<EscadrilleOgooue />} />
            <Route path="/perles-punu" element={<PerlesPunu />} />
            <Route path="/fleche-ebene" element={<FlecheEbene />} />
            <Route path="/chantier-boma" element={<ChantierBoma />} />
            <Route path="/mot-du-jour" element={<MotDuJour />} />
            <Route path="/vibe-check" element={<VibeCheck />} />
            <Route path="/annonces" element={<Announcements />} />
            <Route path="/notifications" element={<Notifications />} />
            <Route path="/chat" element={<Chat />} />
            <Route path="/chat/:conversationId" element={<Chat />} />
            <Route path="/profile" element={<Profile />} />
            <Route path="/settings" element={<Settings />} />
            <Route path="/soutenir" element={<Support />} />
            <Route
              path="/admin"
              element={
                <RequireAdmin>
                  <AdminLayout />
                </RequireAdmin>
              }
            >
              <Route index element={<AdminOverview />} />
              <Route
                path="directory"
                element={
                  <RequireRole check={hasFullAdminAccess}>
                    <AdminUsersDirectory />
                  </RequireRole>
                }
              />
              <Route
                path="reports"
                element={
                  <RequireRole check={hasModerationAccess}>
                    <AdminReports />
                  </RequireRole>
                }
              />
              <Route
                path="verifications"
                element={
                  <RequireRole check={hasModerationAccess}>
                    <AdminVerifications />
                  </RequireRole>
                }
              />
              <Route
                path="photos"
                element={
                  <RequireRole check={hasModerationAccess}>
                    <AdminPhotoReviews />
                  </RequireRole>
                }
              />
              <Route
                path="music"
                element={
                  <RequireRole check={hasFullAdminAccess}>
                    <AdminMusic />
                  </RequireRole>
                }
              />
              <Route
                path="payments"
                element={
                  <RequireRole check={hasFullAdminAccess}>
                    <AdminPayments />
                  </RequireRole>
                }
              />
              <Route
                path="logs"
                element={
                  <RequireRole check={hasFullAdminAccess}>
                    <AdminLogs />
                  </RequireRole>
                }
              />
              <Route
                path="notifications"
                element={
                  <RequireRole check={hasFullAdminAccess}>
                    <AdminNotifications />
                  </RequireRole>
                }
              />
              <Route
                path="ai-partners"
                element={
                  <RequireRole check={hasFullAdminAccess}>
                    <AdminAiPartners />
                  </RequireRole>
                }
              />
              <Route
                path="content/:type"
                element={
                  <RequireRole check={hasContentAccess}>
                    <AdminContent />
                  </RequireRole>
                }
              />
              <Route
                path="fiscal-challenge"
                element={
                  <RequireRole check={hasContentAccess}>
                    <AdminFiscalChallenge />
                  </RequireRole>
                }
              />
              <Route
                path="media"
                element={
                  <RequireRole check={hasContentAccess}>
                    <AdminMedia />
                  </RequireRole>
                }
              />
              <Route
                path="settings"
                element={
                  <RequireRole check={hasFullAdminAccess}>
                    <AdminSettings />
                  </RequireRole>
                }
              />
              <Route
                path="users"
                element={
                  <RequireSuperAdmin>
                    <AdminUsers />
                  </RequireSuperAdmin>
                }
              />
            </Route>
          </Route>
        </Routes>
        )}
      </Suspense>
    </>
  )
}

export default App
