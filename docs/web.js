/* For the version on the home screen: keeps the files on the device, so that the app also starts without a network. */
(function () {
  'use strict';
  const home = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
  const apple = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  let offer = null;            /* other browsers offer to install by themselves; iPhones do not */
  addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); offer = e; });
  window.FR.web = {
    home, apple,
    install: () => { if (!offer) return false; offer.prompt(); offer = null; return true; },
  };
  /* An app on the home screen keeps its match history even when the device runs short of space. */
  if (home && navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  if (!('serviceWorker' in navigator)) return;
  navigator.serviceWorker.register('sw.js').catch(() => { /* not over https: works, but only with a network */ });
  /* Once it is on the home screen, the card reader is stored right away and not only at the first scan. */
  if (home) navigator.serviceWorker.ready.then((r) => r.active.postMessage('reader'));
})();
