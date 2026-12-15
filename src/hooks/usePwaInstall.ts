import { useCallback, useEffect, useState } from 'react';

export interface BeforeInstallPromptEvent extends Event {
  readonly platforms: string[];
  readonly userChoice: Promise<{
    outcome: 'accepted' | 'dismissed';
    platform: string;
  }>;
  prompt(): Promise<void>;
}

declare global {
  interface Window {
    __kopiqoDeferredPrompt?: BeforeInstallPromptEvent | null;
  }
}

export type InstallPlatform = 'ios' | 'android' | 'desktop';

function detectPlatform(): InstallPlatform {
  if (typeof navigator === 'undefined') return 'desktop';
  const ua = navigator.userAgent || '';
  const isIos =
    /iPad|iPhone|iPod/.test(ua) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (isIos) return 'ios';
  if (/Android/i.test(ua)) return 'android';
  return 'desktop';
}

function checkIsStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  const mediaStandalone = window.matchMedia('(display-mode: standalone)').matches;
  const iosStandalone = Boolean(
    (window.navigator as { standalone?: boolean }).standalone
  );
  return mediaStandalone || iosStandalone;
}

export function usePwaInstall() {
  const [deferredPrompt, setDeferredPrompt] =
    useState<BeforeInstallPromptEvent | null>(() =>
      typeof window !== 'undefined' ? (window.__kopiqoDeferredPrompt ?? null) : null
    );
  const [isInstalled, setIsInstalled] = useState<boolean>(() => checkIsStandalone());
  const [showInstallGuide, setShowInstallGuide] = useState<boolean>(false);
  const [installFeedback, setInstallFeedback] = useState<string | null>(null);
  const [platform] = useState<InstallPlatform>(() => detectPlatform());

  useEffect(() => {
    const syncPrompt = () => {
      if (window.__kopiqoDeferredPrompt) {
        setDeferredPrompt(window.__kopiqoDeferredPrompt);
      }
    };

    const onBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      const promptEvent = e as BeforeInstallPromptEvent;
      window.__kopiqoDeferredPrompt = promptEvent;
      setDeferredPrompt(promptEvent);
    };

    const onAppInstalled = () => {
      window.__kopiqoDeferredPrompt = null;
      setDeferredPrompt(null);
      setIsInstalled(true);
      setShowInstallGuide(false);
      setInstallFeedback('Kopiqo installed! Launch it anytime from your home screen.');
    };

    const displayQuery = window.matchMedia('(display-mode: standalone)');
    const onDisplayChange = () => setIsInstalled(checkIsStandalone());

    window.addEventListener('kopiqo:installprompt-ready', syncPrompt);
    window.addEventListener('beforeinstallprompt', onBeforeInstallPrompt);
    window.addEventListener('appinstalled', onAppInstalled);
    displayQuery.addEventListener?.('change', onDisplayChange);

    return () => {
      window.removeEventListener('kopiqo:installprompt-ready', syncPrompt);
      window.removeEventListener('beforeinstallprompt', onBeforeInstallPrompt);
      window.removeEventListener('appinstalled', onAppInstalled);
      displayQuery.removeEventListener?.('change', onDisplayChange);
    };
  }, []);

  const triggerInstall = useCallback(async () => {
    setInstallFeedback(null);

    if (isInstalled) {
      setInstallFeedback('Kopiqo is already running as an installed app.');
      return;
    }

    const promptEvent = deferredPrompt || window.__kopiqoDeferredPrompt;
    if (promptEvent) {
      try {
        await promptEvent.prompt();
        const choice = await promptEvent.userChoice;
        if (choice.outcome === 'accepted') {
          window.__kopiqoDeferredPrompt = null;
          setDeferredPrompt(null);
          setIsInstalled(true);
          setInstallFeedback('Installing Kopiqo to your device...');
        } else {
          setInstallFeedback('Install dismissed. You can install anytime from the menu.');
        }
        return;
      } catch {
        // Fallback to visual guide modal if prompt throws
      }
    }

    setShowInstallGuide(true);
  }, [deferredPrompt, isInstalled]);

  return {
    canNativePrompt: Boolean(deferredPrompt),
    isInstalled,
    platform,
    showInstallGuide,
    setShowInstallGuide,
    installFeedback,
    setInstallFeedback,
    triggerInstall,
  };
}
