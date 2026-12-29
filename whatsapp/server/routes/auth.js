const express = require('express');
const router = express.Router();
const crypto = require('node:crypto');
const { Resend } = require('resend');
const db = require('../db');
const { signToken, verifyToken } = require('../jwt');

const resendApiKey = process.env.RESEND_API_KEY || '';
const resendFrom = process.env.RESEND_FROM_EMAIL || 'Whape <otp@qrwalla.in>';
const resend = resendApiKey ? new Resend(resendApiKey) : null;

const challenges = new Map();

// Rate limiting maps (sliding window in memory)
const ipSendRateMap = new Map();   // ip -> [timestamps]
const ipVerifyRateMap = new Map(); // ip -> [timestamps]

const MAX_SEND_PER_IP_10M = 10;           // Max 10 send-otp requests per IP per 10m
const MAX_VERIFY_PER_IP_10M = 20;         // Max 20 verify-otp requests per IP per 10m

function getClientIp(req) {
  return req.ip || req.connection?.remoteAddress || 'unknown';
}

function checkIpRateLimit(map, ip, maxRequests, windowMs = 10 * 60 * 1000) {
  if (!ip || ip === 'unknown') return { allowed: true };
  const now = Date.now();
  const timestamps = (map.get(ip) || []).filter(ts => now - ts < windowMs);
  if (timestamps.length >= maxRequests) {
    const oldest = timestamps[0];
    const retryAfter = Math.ceil((windowMs - (now - oldest)) / 1000);
    return { allowed: false, retryAfter };
  }
  timestamps.push(now);
  map.set(ip, timestamps);
  return { allowed: true };
}

/**
 * POST /api/auth/send-otp
 * Generates and sends a 6-digit OTP code to the user's email via Resend with rate limiting
 */
router.post('/send-otp', async (req, res) => {
  try {
    const { email } = req.body;
    if (typeof email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) || email.length > 254) {
      return res.status(400).json({ success: false, error: 'A valid email address is required.' });
    }

    const clientIp = getClientIp(req);
    const ipLimit = checkIpRateLimit(ipSendRateMap, clientIp, MAX_SEND_PER_IP_10M);
    if (!ipLimit.allowed) {
      return res.status(429).json({
        success: false,
        error: `Too many code requests from your network. Please wait ${ipLimit.retryAfter} seconds before trying again.`,
        retryAfter: ipLimit.retryAfter
      });
    }

    const cleanEmail = email.trim().toLowerCase();
    if (!resend) return res.status(503).json({ success: false, error: 'Email verification is unavailable.' });
    const otp = String(crypto.randomInt(100000, 1000000));
    const digest = crypto.createHash('sha256').update(cleanEmail + otp).digest('hex');
    if (!await db.beginEmailChallenge(cleanEmail, digest, challenges)) {
      return res.status(429).json({ success: false, error: 'Please wait 60 seconds before requesting a new code.', retryAfter: 60 });
    }

    // Send email via Resend
    const { data, error } = await resend.emails.send({
      from: resendFrom,
      to: cleanEmail,
      subject: `${otp} is your Whape verification code`,
      html: `
        <!DOCTYPE html>
        <html>
        <head>
          <meta charset="utf-8">
          <style>
            body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #FAFAFA; margin: 0; padding: 40px 20px; color: #1A1916; }
            .card { max-width: 480px; margin: 0 auto; background: #FFFFFF; border: 1px solid #E5E5E5; border-radius: 12px; padding: 36px; box-shadow: 0 2px 8px rgba(0,0,0,0.04); }
            .logo { font-size: 22px; font-weight: 700; color: #1A1916; letter-spacing: -0.5px; margin-bottom: 24px; }
            h1 { font-size: 18px; font-weight: 600; margin: 0 0 12px 0; color: #1A1916; }
            p { font-size: 14px; line-height: 1.5; color: #6B6860; margin: 0 0 24px 0; }
            .otp-box { background: #F5F5F5; border: 1px solid #E5E5E5; border-radius: 8px; padding: 18px; text-align: center; font-size: 32px; font-weight: 700; letter-spacing: 6px; font-family: monospace; color: #1A1916; margin: 24px 0; }
            .footer { font-size: 12px; color: #B0AEA8; margin-top: 32px; border-top: 1px solid #E5E5E5; padding-top: 20px; }
          </style>
        </head>
        <body>
          <div class="card">
            <div class="logo">Whape</div>
            <h1>Verification code</h1>
            <p>Use the 6-digit code below to sign in to your Whape developer workspace. This code is valid for 10 minutes.</p>
            <div class="otp-box">${otp}</div>
            <p style="font-size: 12px; color: #8E8B82;">If you didn't request this verification code, you can safely ignore this email.</p>
            <div class="footer">
              Whape · WhatsApp Developer Gateway
            </div>
          </div>
        </body>
        </html>
      `
    }).catch(error => ({ error }));

    if (error) {
      await db.clearEmailChallenge(cleanEmail, digest, challenges);
      console.error('[Resend Error]:', error);
      return res.status(500).json({ success: false, error: 'Failed to dispatch email. Please check your address or try again.' });
    }

    console.log(`[AUTH] OTP dispatched to ${cleanEmail} (MessageId: ${data?.id})`);

    return res.json({
      success: true,
      message: `Verification code sent to ${cleanEmail}`,
      cooldownSeconds: 60
    });
  } catch (err) {
    console.error('[AUTH /send-otp Error]:', err);
    return res.status(500).json({ success: false, error: err.message || 'Internal server error' });
  }
});

/**
 * POST /api/auth/verify-otp
 * Consumes a single-use email code and logs the user in
 */
router.post('/verify-otp', async (req, res) => {
  try {
    const { email, otp, name } = req.body;
    if (typeof email !== 'string' || !otp) {
      return res.status(400).json({ success: false, error: 'Email and verification code are required.' });
    }

    const clientIp = getClientIp(req);
    const ipLimit = checkIpRateLimit(ipVerifyRateMap, clientIp, MAX_VERIFY_PER_IP_10M);
    if (!ipLimit.allowed) {
      return res.status(429).json({
        success: false,
        error: `Too many verification attempts from your network. Please wait ${ipLimit.retryAfter} seconds.`,
        retryAfter: ipLimit.retryAfter
      });
    }

    const cleanEmail = email.trim().toLowerCase();
    const cleanOtp = String(otp).trim();

    const digest = crypto.createHash('sha256').update(cleanEmail + cleanOtp).digest('hex');
    if (!/^\d{6}$/.test(cleanOtp) || !await db.consumeEmailChallenge(cleanEmail, digest, challenges)) {
      return res.status(400).json({ success: false, error: 'Invalid or expired verification code.' });
    }

    // Resolve or generate user profile in Supabase PostgreSQL
    const profile = await db.resolveUser(cleanEmail);
    if (profile.role === 'banned') {
      return res.status(403).json({ success: false, error: 'Your account has been suspended by the administrator.' });
    }
    const token = signToken({
      id: profile.id,
      email: cleanEmail,
      role: profile.role || (cleanEmail === 'sarangwalle@gmail.com' ? 'admin' : 'user'),
      plan: profile.plan || (cleanEmail === 'sarangwalle@gmail.com' ? 'pro' : 'free')
    });

    const user = {
      id: profile.id,
      email: cleanEmail,
      name: name?.trim() || cleanEmail.split('@')[0],
      role: profile.role || (cleanEmail === 'sarangwalle@gmail.com' ? 'admin' : 'user'),
      plan: profile.plan || 'free',
      daily_limit: profile.daily_limit || 100
    };

    return res.json({
      success: true,
      message: 'Verified successfully',
      token,
      user
    });
  } catch (err) {
    console.error('[AUTH /verify-otp Error]:', err);
    return res.status(500).json({ success: false, error: err.message || 'Internal server error' });
  }
});

/**
 * GET /api/auth/me
 * Validates JWT token and returns verified session
 */
router.get('/me', async (req, res) => {
  try {
    let token = null;
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      token = authHeader.slice(7).trim();
    } else if (req.headers['x-auth-token']) {
      token = req.headers['x-auth-token'].trim();
    }

    if (!token) {
      return res.status(401).json({ success: false, error: 'Authentication required. No token provided.' });
    }

    const decoded = verifyToken(token);
    const profile = await db.resolveUser(decoded.email || decoded.id);
    return res.json({
      success: true,
      user: {
        id: profile.id,
        email: profile.email || decoded.email,
        name: profile.name || (profile.email || decoded.email).split('@')[0],
        role: profile.role || 'user',
        plan: profile.plan || 'free',
        daily_limit: profile.daily_limit || 100
      }
    });
  } catch (err) {
    return res.status(401).json({ success: false, error: `Invalid or expired session: ${err.message}` });
  }
});

module.exports = router;
