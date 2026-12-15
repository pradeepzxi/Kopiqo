import { Suspense, lazy } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AppNavbar } from './components/AppNavbar';
import { InstallGuideModal } from './components/InstallGuideModal';
import { useKopiqoStore } from './hooks/useKopiqoStore';
import { usePwaInstall } from './hooks/usePwaInstall';
import { LandingPage } from './pages/LandingPage';
import { PrintWorkspacePage } from './pages/PrintWorkspacePage';

const AdminPage = lazy(() =>
  import('./pages/AdminPage').then((mod) => ({ default: mod.AdminPage }))
);

export function App() {
  const store = useKopiqoStore();
  const pwa = usePwaInstall();

  return (
    <BrowserRouter>
      <div className="min-h-screen bg-[#FAFAFA] text-[#09090B]">
        <AppNavbar
          isInstalled={pwa.isInstalled}
          onInstallClick={pwa.triggerInstall}
        />

        <main>
          <Routes>
            <Route
              path="/"
              element={
                <LandingPage
                  evaluatedSlots={store.evaluatedSlots}
                  isInstalled={pwa.isInstalled}
                  canNativePrompt={pwa.canNativePrompt}
                  installFeedback={pwa.installFeedback}
                  onInstallClick={pwa.triggerInstall}
                  onOpenInstallGuide={() => pwa.setShowInstallGuide(true)}
                />
              }
            />
            <Route
              path="/print"
              element={
                <PrintWorkspacePage
                  pricing={store.pricing}
                  evaluatedSlots={store.evaluatedSlots}
                  myOrders={store.myOrders}
                  onOrderSubmitted={store.refreshPublicState}
                />
              }
            />
            <Route
              path="/admin"
              element={
                <Suspense
                  fallback={
                    <div className="flex min-h-[50vh] items-center justify-center text-sm text-zinc-500">
                      Loading...
                    </div>
                  }
                >
                  <AdminPage
                    pricing={store.pricing}
                    slots={store.slots}
                    evaluatedSlots={store.evaluatedSlots}
                    onRefreshPublic={store.refreshPublicState}
                  />
                </Suspense>
              }
            />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </main>

        <InstallGuideModal
          open={pwa.showInstallGuide}
          onClose={() => pwa.setShowInstallGuide(false)}
          defaultPlatform={pwa.platform}
        />
      </div>
    </BrowserRouter>
  );
}

export default App;
