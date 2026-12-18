// ============================================================
// سيرفر إرسال الإشعارات — Tree Pharma (Vercel Function)
// بيبعت الإشعار لكل المشتركين في جدول push_subscriptions
// محمي بتوكن دخول الأدمن (Supabase Auth) — محدش يقدر يبعت غيرك
// ============================================================
const webpush = require('web-push');

const SUPABASE_URL = 'https://xspkizefwwhqdhxxewvj.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_JTxJIB3ess8YXhxhnB-qzQ_cSyQVCjz';

// التأكد إن اللي بينده فعلاً أدمن مسجل دخول
async function isAdmin(token) {
    if (!token) return false;
    try {
        const r = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
            headers: { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${token}` }
        });
        return r.ok;
    } catch (e) {
        return false;
    }
}

function serviceHeaders() {
    return {
        apikey: process.env.SUPABASE_SERVICE_ROLE_KEY,
        Authorization: `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}`,
        'Content-Type': 'application/json'
    };
}

// قراية كل الاشتراكات (على دفعات لو القايمة كبرت) + إزالة أي تكرار
// phone (اختياري): لو موجود بنبعت لعميل واحد بس — اللي حالة طلبه اتغيرت
async function getAllSubs(phone) {
    const rows = [];
    let offset = 0;
    while (true) {
        let q = `${SUPABASE_URL}/rest/v1/push_subscriptions?select=id,endpoint,p256dh,auth_key,sent_count&order=id.asc&limit=1000&offset=${offset}`;
        if (phone) q += `&phone=eq.${encodeURIComponent(phone)}`;
        const r = await fetch(q, { headers: serviceHeaders() });
        if (!r.ok) throw new Error('failed to read subscriptions');
        const batch = await r.json();
        rows.push(...batch);
        if (batch.length < 1000) break;
        offset += 1000;
    }
    const seen = new Set();
    return rows.filter(s => { if (seen.has(s.endpoint)) return false; seen.add(s.endpoint); return true; });
}

module.exports = async (req, res) => {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    if (req.method !== 'POST') return res.status(405).json({ error: 'method not allowed' });
    try {
        // (1) الحماية: لازم يكون أدمن مسجل دخول
        const token = req.headers['x-admin-token'];
        if (!(await isAdmin(token))) return res.status(401).json({ error: 'غير مصرح لك بالإرسال' });

        // (2) التحقق من البيانات
        const { title, body, url, phone } = req.body || {};
        if (!title || !body) return res.status(400).json({ error: 'العنوان ونص الإشعار مطلوبين' });

        // (3) مفاتيح الإرسال (سرية — محفوظة في Vercel)
        webpush.setVapidDetails(
            process.env.VAPID_SUBJECT || 'mailto:admin@treepharma.app',
            process.env.VAPID_PUBLIC_KEY,
            process.env.VAPID_PRIVATE_KEY
        );

        // (4) الإرسال لكل المشتركين (أو لعميل واحد لو حددنا رقمه — تغيير حالة طلبه)
        const subs = await getAllSubs(phone || null);
        let sent = 0, failed = 0, removed = 0;

        await Promise.all(subs.map(async (s) => {
            try {
                await webpush.sendNotification(
                    { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth_key } },
                    JSON.stringify({ title, body, url: url || '/' })
                );
                sent++;
                // تحديث عداد الإشعارات وآخر إشعار وصل للمشترك (من غير انتظار النتيجة)
                fetch(`${SUPABASE_URL}/rest/v1/push_subscriptions?id=eq.${s.id}`, {
                    method: 'PATCH',
                    headers: serviceHeaders(),
                    body: JSON.stringify({ sent_count: (s.sent_count || 0) + 1, last_sent: new Date().toISOString() })
                }).catch(() => {});
            } catch (err) {
                failed++;
                // 404/410 = العميل مسح الإشعارات أو المفتاح انتهى → نشيله من القايمة
                if (err.statusCode === 404 || err.statusCode === 410) {
                    try {
                        const d = await fetch(`${SUPABASE_URL}/rest/v1/push_subscriptions?id=eq.${s.id}`, {
                            method: 'DELETE',
                            headers: serviceHeaders()
                        });
                        if (d.ok) removed++;
                    } catch (e) {}
                }
            }
        }));

        // (5) تقرير الوصول
        return res.status(200).json({ total: subs.length, sent, failed, removed });
    } catch (e) {
        return res.status(500).json({ error: 'خطأ في السيرفر' });
    }
};
