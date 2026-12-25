if ('serviceWorker' in navigator && window.isSecureContext) {
  navigator.serviceWorker.register('sw.js').catch(error=>console.warn('Offline page unavailable',error.message));
}
