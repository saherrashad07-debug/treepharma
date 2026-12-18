// ============================================================
// قايمة مشتركي الإشعارات — Tree Pharma (Vercel Function)
// بترجّع بيانات المشتركين للوحة الأدمن فقط (محمية بتوكن الأدمن)
// بتقرا من Supabase بمفتاح الخدمة السري — مش من المتصفح
// ============================================================
const SUPABASE_URL = 'https://xspkizefwwhqdhxxewvj.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_JTxJIB3ess8YXhxhnB-qzQ_cSyQVCjz';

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

module.exports = async (req, res) => {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    if (req.method !== 'GET') return res.status(405).json({ error: 'method not allowed' });
    try {
        const token = req.headers['x-admin-token'];
        if (!(await isAdmin(token))) return res.status(401).json({ error: 'غير مصرح لك' });

        const r = await fetch(
            `${SUPABASE_URL}/rest/v1/push_subscriptions?select=name,phone,device,created_at,sent_count,last_sent&order=created_at.desc&limit=1000`,
            { headers: { apikey: process.env.SUPABASE_SERVICE_ROLE_KEY, Authorization: `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}` } }
        );
        if (!r.ok) return res.status(500).json({ error: 'فشل قراية القايمة' });
        const data = await r.json();
        return res.status(200).json(data);
    } catch (e) {
        return res.status(500).json({ error: 'خطأ في السيرفر' });
    }
};
