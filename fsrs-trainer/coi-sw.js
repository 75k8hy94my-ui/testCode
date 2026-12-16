// Retire the old optimizer worker at its original /fsrs-trainer/ scope.
self.addEventListener('install', (event) => event.waitUntil(self.skipWaiting()));
self.addEventListener('activate', (event) => event.waitUntil(self.registration.unregister()));
