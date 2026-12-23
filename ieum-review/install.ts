// Loaded by index.html only, so the test pages stay without a service worker. A failure changes nothing for the visitor.
if ('serviceWorker' in navigator) addEventListener('load', () => { navigator.serviceWorker.register('./sw.js').catch(() => {}) })
