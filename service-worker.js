const CACHE_NAME = 'tree-pharma-cache-v5'; // تم رفع رقم الإصدار لإضافة دعم الإشعارات (Web Push)

// قائمة الملفات الأساسية للتطبيق (المنتجات بتتتحمل من الداتابيز مش من ملفات محلية)
const urlsToCache = [
    './',
    './index.html',
    './manifest.json',
    './logo.jpg.jpg'
];

// 1. تثبيت الـ Service Worker وحفظ الملفات الأساسية
self.addEventListener('install', event => {
    self.skipWaiting(); // إجبار التفعيل فوراً بدون انتظار إغلاق الصفحات
    event.waitUntil(
        caches.open(CACHE_NAME)
            .then(cache => cache.addAll(urlsToCache))
    );
});

// 2. تفعيل الـ Service Worker وحذف الكاش القديم فوراً
self.addEventListener('activate', event => {
    event.waitUntil(
        caches.keys().then(cacheNames => {
            return Promise.all(
                cacheNames.map(cache => {
                    if (cache !== CACHE_NAME) {
                        return caches.delete(cache); // مسح أي كاش قديم فوراً
                    }
                })
            );
        })
    );
    self.clients.claim(); // السيطرة على جميع الصفحات المفتوحة فوراً
});

// 3. استراتيجية الجلب (Network First للـ HTML والـ JSON - Cache First للصور)
self.addEventListener('fetch', event => {
    const requestUrl = new URL(event.request.url);

    // طلبات السيرفر (api/) بتتعمل دايماً من النت مباشرة — مفيش كاش خالص
    if (requestUrl.origin === self.location.origin && requestUrl.pathname.startsWith('/api/')) {
        return; // سيب الطلب يمشي طبيعي من غير تدخل
    }

    // للملفات الأساسية وملفات البيانات (HTML, JSON): ابحث عن النسخة الجديدة من الإنترنت أولاً
    if (event.request.mode === 'navigate' || requestUrl.pathname.endsWith('.json') || requestUrl.pathname.endsWith('.html')) {
        event.respondWith(
            fetch(event.request, { cache: 'no-cache' }).then(response => {
                // لو الرد تمام، احفظ النسخة الجديدة في الكاش واعرضها
                const responseToCache = response.clone();
                caches.open(CACHE_NAME).then(cache => {
                    cache.put(event.request, responseToCache);
                });
                return response;
            }).catch(() => {
                // لو مفيش إنترنت، اعرض النسخة القديمة المحفوظة
                return caches.match(event.request);
            })
        );
    } else {
        // للصور والملفات الثابتة: اعرض من الكاش أولاً لسرعة الفتح، ولو مش موجودة جيبها من النت
        event.respondWith(
            caches.match(event.request).then(response => {
                return response || fetch(event.request);
            })
        );
    }
});

// 4. استقبال الإشعارات (Web Push) — بيوصل للعميل حتى لو الموقع قافل
self.addEventListener('push', event => {
    let data = {};
    try {
        data = event.data ? event.data.json() : {};
    } catch (e) {
        data = { title: 'تري فارما', body: '' };
    }
    const title = data.title || 'تري فارما';
    const options = {
        body: data.body || '',
        icon: './logo.jpg.jpg',
        badge: './logo.jpg.jpg',
        dir: 'rtl',
        lang: 'ar',
        vibrate: [100, 50, 100],
        tag: 'tree-pharma-' + Date.now(),
        data: { url: data.url || './' }
    };
    event.waitUntil(self.registration.showNotification(title, options));
});

// 5. لما العميل يدوس على الإشعار → افتح الموقع
self.addEventListener('notificationclick', event => {
    event.notification.close();
    const url = (event.notification.data && event.notification.data.url) || './';
    event.waitUntil(
        self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(clientList => {
            // لو الموقع فاتح في تاب → روح للرابط هناك
            for (const client of clientList) {
                if ('focus' in client && 'navigate' in client) {
                    return client.navigate(url).then(() => client.focus());
                }
            }
            // لو مقفول → افتح تاب جديد
            return self.clients.openWindow(url);
        }).catch(() => self.clients.openWindow(url))
    );
});
