import {useEffect, useState} from 'react';
import type {ShowToast} from '../types';

interface InstallPrompt extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{outcome: 'accepted' | 'dismissed'}>;
}

export function useAppPreferences(showToast: ShowToast) {
  const [isDarkMode, setIsDarkMode] = useState<boolean>(() => {
    try {
      const theme = localStorage.getItem('theme');
      return theme === 'dark' || (!theme && window.matchMedia('(prefers-color-scheme: dark)').matches);
    } catch {
      return window.matchMedia('(prefers-color-scheme: dark)').matches;
    }
  });
  // PWA Install Prompt
  const [deferredPrompt, setDeferredPrompt] = useState<InstallPrompt | null>(null);

  // OS Detection for Mobile Bottom Sheets
  const [os, setOs] = useState<'ios' | 'android' | 'desktop'>('desktop');

  useEffect(() => {
    const userAgent = navigator.userAgent || navigator.vendor;
    if (/android/i.test(userAgent)) setOs('android');
    else if (/iPad|iPhone|iPod/.test(userAgent)) setOs('ios');

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as InstallPrompt);
    };
    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);

    return () => window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
  }, []);

  // Sync Theme with DOM and the browser toolbar (including installed apps).
  useEffect(() => {
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute('content', isDarkMode ? '#0b1424' : '#f5f7fb');
    if (isDarkMode) {
      document.documentElement.classList.add('dark');
      try {
        localStorage.setItem('theme', 'dark');
      } catch {}
    } else {
      document.documentElement.classList.remove('dark');
      try {
        localStorage.setItem('theme', 'light');
      } catch {}
    }
  }, [isDarkMode]);

  const toggleTheme = () => setIsDarkMode((prev) => !prev);
  const handleInstallClick = () => {
    if (deferredPrompt) {
      deferredPrompt.prompt();
      deferredPrompt.userChoice.then((choice) => {
        if (choice.outcome === 'accepted') {
          showToast('Aplicativo instalado!', 'success');
        }
        setDeferredPrompt(null);
      });
    }
  };

  return {isDarkMode, toggleTheme, os, deferredPrompt, handleInstallClick};
}
