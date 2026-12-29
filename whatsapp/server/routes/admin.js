const express = require('express');
const router = express.Router();
const whatsAppService = require('../whatsapp');
const db = require('../db');
const { adminAuth } = require('../middleware/adminAuth');

function safeDecode(val) {
    if (!val || typeof val !== 'string') return '';
    try {
        return decodeURIComponent(val.replace(/\+/g, ' ')).trim();
    } catch {
        return val.trim();
    }
}

const ipGeoCache = new Map();

function normalizeIp(raw) {
    if (!raw || typeof raw !== 'string') return '';
    let ip = raw.trim().replace(/^::ffff:/i, '');
    if (ip.startsWith('[')) {
        const idx = ip.indexOf(']');
        if (idx !== -1) ip = ip.slice(1, idx);
    } else if (/^\d{1,3}(\.\d{1,3}){3}:\d+$/.test(ip)) {
        ip = ip.split(':')[0];
    }
    return ip.trim();
}

function isPrivateIp(ip) {
    const clean = normalizeIp(ip);
    if (!clean) return false;
    return (
        clean === '::1' ||
        clean === '127.0.0.1' ||
        clean === '0.0.0.0' ||
        clean.startsWith('127.') ||
        clean.startsWith('192.168.') ||
        clean.startsWith('10.') ||
        /^172\.(1[6-9]|2\d|3[0-1])\./.test(clean)
    );
}

function extractClientIp(req) {
    const direct = [
        req.headers['cf-connecting-ip'],
        req.headers['true-client-ip'],
        req.headers['x-real-ip'],
    ]
        .map((v) => normalizeIp(Array.isArray(v) ? v[0] : v))
        .filter(Boolean);

    for (const c of direct) {
        if (!isPrivateIp(c)) return c;
    }

    const xff = req.headers['x-forwarded-for'];
    if (xff) {
        const raw = Array.isArray(xff) ? xff.join(',') : xff;
        const chain = raw.split(',').map(normalizeIp).filter(Boolean);
        const pub = chain.find((c) => !isPrivateIp(c));
        if (pub) return pub;
        if (chain[0]) return chain[0];
    }

    return direct[0] || normalizeIp(req.ip || req.socket?.remoteAddress || '') || '';
}

async function resolveGeoFromIp(ip) {
    if (!ip || isPrivateIp(ip)) return { city: '', country: '' };
    const cached = ipGeoCache.get(ip);
    if (cached) return cached;

    try {
        const whoRes = await fetch(`https://ipwho.is/${encodeURIComponent(ip)}`, {
            signal: AbortSignal.timeout(1500)
        });
        if (whoRes.ok) {
            const data = await whoRes.json();
            if (data && data.success !== false) {
                const geo = {
                    city: safeDecode(data.city || ''),
                    country: safeDecode(data.country_code || '')
                };
                if (geo.city || geo.country) {
                    if (ipGeoCache.size > 1000) ipGeoCache.clear();
                    ipGeoCache.set(ip, geo);
                    return geo;
                }
            }
        }
    } catch {
        // Fallback to ip-api below
    }

    try {
        const res = await fetch(`http://ip-api.com/json/${encodeURIComponent(ip)}?fields=status,city,countryCode`, {
            signal: AbortSignal.timeout(1500)
        });
        if (res.ok) {
            const data = await res.json();
            if (data && data.status === 'success') {
                const geo = {
                    city: safeDecode(data.city || ''),
                    country: safeDecode(data.countryCode || '')
                };
                if (ipGeoCache.size > 1000) ipGeoCache.clear();
                ipGeoCache.set(ip, geo);
                return geo;
            }
        }
    } catch {
        // Ignore lookup timeout/failure
    }
    return { city: '', country: '' };
}

/**
 * Public Visitor Heartbeat Ping
 * POST /api/admin/whape/ping
 */
router.post('/whape/ping', async (req, res) => {
    try {
        const { sessionId, page, referrer, userAgent, country: bodyCountry, city: bodyCity, device: bodyDevice, skipDbInsert } = req.body || {};
        const ip = extractClientIp(req);
        const headerCountry = safeDecode(req.headers['cf-ipcountry'] || req.headers['x-vercel-ip-country'] || '');
        const headerCity = safeDecode(req.headers['cf-ipcity'] || req.headers['x-vercel-ip-city'] || '');

        let country = safeDecode(bodyCountry) || headerCountry;
        let city = safeDecode(bodyCity) || headerCity;

        if (ip && isPrivateIp(ip)) {
            country = country || 'Localhost';
            city = city || 'Dev';
        } else if ((!city || !country) && ip) {
            const geo = await resolveGeoFromIp(ip);
            if (!city && geo.city) city = geo.city;
            if (!country && geo.country) country = geo.country;
        }

        const device = bodyDevice || (req.headers['user-agent']?.includes('Mobi') ? 'Mobile' : 'Desktop');

        const result = db.recordVisitorPing({
            sessionId,
            ip,
            page: page || '/',
            referrer: referrer || 'Direct',
            userAgent: userAgent || req.headers['user-agent'] || '',
            country,
            city,
            device,
            skipDbInsert: Boolean(skipDbInsert)
        });

        res.json({
            success: true,
            activeCount: result.activeCount,
            sessionId: result.sessionId
        });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

// Admin Authentication Middleware for admin actions (Strict token check via adminAuth)
router.use(adminAuth);

/**
 * GET /api/admin/whape/overview
 * Complete telemetry overview for the Portfolio Admin Panel
 */
router.get('/whape/overview', async (req, res) => {
    try {
        const overview = await db.getAdminOverview();
        const activeSessions = [...whatsAppService.userSessions.values()].filter(session => session.ready).length;

        res.json({
            success: true,
            gateway: {
                ready: true,
                connectedPhone: null,
                activeByodSessions: activeSessions,
                mode: 'own_device'
            },
            ...overview
        });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

/**
 * GET /api/admin/whape/visitors
 * Live sorted active visitors
 */
router.get('/whape/visitors', (req, res) => {
    try {
        const sortBy = req.query.sort || 'lastSeen';
        const order = req.query.order || 'desc';
        const visitors = db.getActiveVisitors(sortBy, order);
        res.json({
            success: true,
            ...visitors
        });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

/**
 * POST /api/admin/whape/send
 * Direct Admin Test Dispatcher
 */
router.post('/whape/send', (req, res) => {
    res.status(410).json({ success: false, error: 'Use your linked account and API key to send messages.' });
});

router.use('/whatsapp', (req, res) => {
    res.status(410).json({ success: false, error: 'Connect your account from the workspace.' });
});

module.exports = router;
