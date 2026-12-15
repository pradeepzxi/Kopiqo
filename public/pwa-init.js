window.__kopiqoDeferredPrompt = null;
window.addEventListener('beforeinstallprompt', function (e) {
  e.preventDefault();
  window.__kopiqoDeferredPrompt = e;
  window.dispatchEvent(new CustomEvent('kopiqo:installprompt-ready'));
});
