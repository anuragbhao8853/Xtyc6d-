import crypto from 'crypto';
import dotenv from 'dotenv';
import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';

dotenv.config();

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.set('trust proxy', 1);
app.use(express.json({ limit: '20mb' }));

// Load Firebase projectId safely for ID token verification
interface FirebaseAppletConfig {
  projectId?: string;
}
let firebaseProjectId = '';
try {
  const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
  if (fs.existsSync(cfgPath)) {
    const raw = JSON.parse(fs.readFileSync(cfgPath, 'utf8')) as FirebaseAppletConfig;
    firebaseProjectId = raw.projectId || '';
  }
} catch {
  firebaseProjectId = '';
}

// --- Google Public Cert Cache for Firebase ID Token Verification ---
let certCache: { certs: Record<string, string>; expiresAt: number } = {
  certs: {},
  expiresAt: 0,
};

async function getFirebasePublicCerts(): Promise<Record<string, string>> {
  if (Date.now() < certCache.expiresAt && Object.keys(certCache.certs).length > 0) {
    return certCache.certs;
  }
  const resp = await fetch(
    'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com'
  );
  if (!resp.ok) {
    throw new Error('Failed to load Firebase public certificates');
  }
  const cacheControl = resp.headers.get('cache-control') || '';
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/);
  const maxAgeMs = maxAgeMatch ? Number(maxAgeMatch[1]) * 1000 : 3600 * 1000;
  const certs = (await resp.json()) as Record<string, string>;
  certCache = {
    certs,
    expiresAt: Date.now() + maxAgeMs,
  };
  return certs;
}

function base64UrlDecode(str: string): Buffer {
  const padded = str.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((str.length + 3) % 4);
  return Buffer.from(padded, 'base64');
}

interface VerifiedRequest extends Request {
  authUid?: string;
  authEmail?: string;
}

async function verifyFirebaseIdToken(token: string): Promise<{ uid: string; email?: string }> {
  const parts = token.split('.');
  if (parts.length !== 3) {
    throw new Error('Malformed token');
  }
  const [headerB64, payloadB64, sigB64] = parts;
  const header = JSON.parse(base64UrlDecode(headerB64).toString('utf8')) as {
    alg?: string;
    kid?: string;
  };
  const payload = JSON.parse(base64UrlDecode(payloadB64).toString('utf8')) as {
    aud?: string;
    iss?: string;
    sub?: string;
    exp?: number;
    iat?: number;
    email?: string;
  };

  if (header.alg !== 'RS256' || !header.kid) {
    throw new Error('Unsupported token algorithm');
  }
  const nowSec = Math.floor(Date.now() / 1000);
  if (!payload.exp || payload.exp <= nowSec) {
    throw new Error('Token expired');
  }
  if (!payload.sub || typeof payload.sub !== 'string' || payload.sub.length > 128) {
    throw new Error('Invalid subject');
  }
  if (firebaseProjectId) {
    if (payload.aud !== firebaseProjectId) {
      throw new Error('Invalid token audience');
    }
    if (payload.iss !== `https://securetoken.google.com/${firebaseProjectId}`) {
      throw new Error('Invalid token issuer');
    }
  }

  const certs = await getFirebasePublicCerts();
  const cert = certs[header.kid];
  if (!cert) {
    throw new Error('Unknown signing key');
  }

  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(`${headerB64}.${payloadB64}`);
  verifier.end();
  const signature = base64UrlDecode(sigB64);
  if (!verifier.verify(cert, signature)) {
    throw new Error('Invalid token signature');
  }

  return { uid: payload.sub, email: payload.email };
}

async function requireAuth(req: VerifiedRequest, res: Response, next: NextFunction) {
  try {
    const authHeader = req.headers.authorization || '';
    if (!authHeader.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    const token = authHeader.slice(7).trim();
    const verified = await verifyFirebaseIdToken(token);
    req.authUid = verified.uid;
    req.authEmail = verified.email;
    next();
  } catch (err) {
    res.status(401).json({ error: err instanceof Error ? err.message : 'Unauthorized' });
  }
}

// --- Secure Media Upload & Serving ---
const UPLOAD_DIR = path.resolve(process.cwd(), 'uploads');
if (!fs.existsSync(UPLOAD_DIR)) {
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
}

const ALLOWED_MIME_TYPES: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'video/mp4': 'mp4',
  'video/webm': 'webm',
  'audio/webm': 'webm',
  'audio/ogg': 'ogg',
  'audio/mpeg': 'mp3',
  'audio/mp4': 'm4a',
  'application/pdf': 'pdf',
  'text/plain': 'txt',
};

const MAX_UPLOAD_BYTES = 15 * 1024 * 1024;

app.post('/api/media/upload', requireAuth, (req: VerifiedRequest, res: Response) => {
  try {
    const { dataBase64, mimeType, fileName } = req.body as {
      dataBase64?: unknown;
      mimeType?: unknown;
      fileName?: unknown;
    };

    if (typeof dataBase64 !== 'string' || typeof mimeType !== 'string') {
      res.status(400).json({ error: 'Invalid upload payload' });
      return;
    }

    const cleanMime = mimeType.split(';')[0].trim().toLowerCase();
    const ext = ALLOWED_MIME_TYPES[cleanMime];
    if (!ext) {
      res.status(400).json({ error: 'Unsupported media file type' });
      return;
    }

    const base64Body = dataBase64.includes(',') ? dataBase64.split(',')[1] : dataBase64;
    const buffer = Buffer.from(base64Body, 'base64');
    if (buffer.length === 0 || buffer.length > MAX_UPLOAD_BYTES) {
      res.status(400).json({ error: 'File size exceeds 15 MB limit or is empty' });
      return;
    }

    const fileId = `${Date.now()}_${crypto.randomBytes(8).toString('hex')}.${ext}`;
    const resolvedPath = path.resolve(UPLOAD_DIR, fileId);
    if (!resolvedPath.startsWith(UPLOAD_DIR + path.sep)) {
      res.status(403).json({ error: 'Invalid storage path' });
      return;
    }

    fs.writeFileSync(resolvedPath, buffer);
    const metaPath = path.resolve(UPLOAD_DIR, `${fileId}.json`);
    if (metaPath.startsWith(UPLOAD_DIR + path.sep)) {
      fs.writeFileSync(
        metaPath,
        JSON.stringify({ mimeType: cleanMime, size: buffer.length, ownerUid: req.authUid })
      );
    }

    const safeName =
      typeof fileName === 'string' && fileName.trim().length > 0
        ? fileName.replace(/[^a-zA-Z0-9._\- ]/g, '').slice(0, 120)
        : fileId;

    res.json({
      url: `/api/media/${fileId}`,
      name: safeName,
      size: buffer.length,
      mimeType: cleanMime,
    });
  } catch {
    res.status(500).json({ error: 'Failed to process media upload' });
  }
});

app.get('/api/media/:fileId', (req: Request, res: Response) => {
  const fileId = String(req.params.fileId || '');
  if (!/^[a-zA-Z0-9_]+\.[a-z0-9]+$/.test(fileId)) {
    res.status(400).json({ error: 'Invalid file identifier' });
    return;
  }
  const resolvedPath = path.resolve(UPLOAD_DIR, fileId);
  if (!resolvedPath.startsWith(UPLOAD_DIR + path.sep) || !fs.existsSync(resolvedPath)) {
    res.status(404).json({ error: 'Media not found' });
    return;
  }

  let mimeType = 'application/octet-stream';
  const metaPath = path.resolve(UPLOAD_DIR, `${fileId}.json`);
  if (metaPath.startsWith(UPLOAD_DIR + path.sep) && fs.existsSync(metaPath)) {
    try {
      const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8')) as { mimeType?: string };
      if (meta.mimeType) mimeType = meta.mimeType;
    } catch {
      // Fallback to extension map
    }
  }

  res.setHeader('Content-Type', mimeType);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
  res.sendFile(resolvedPath);
});

// --- Secure OTP Verification Service ---
const OTP_SECRET = process.env.OTP_SECRET || crypto.randomBytes(32).toString('hex');
interface OtpRecord {
  hash: string;
  expiresAt: number;
  attempts: number;
  target: string;
}
const otpStore = new Map<string, OtpRecord>();

function hashOtp(uid: string, target: string, code: string): string {
  return crypto
    .createHmac('sha256', OTP_SECRET)
    .update(`${uid}:${target}:${code}`)
    .digest('hex');
}

app.post('/api/otp/request', requireAuth, async (req: VerifiedRequest, res: Response) => {
  try {
    const uid = req.authUid!;
    const { target, channel } = req.body as { target?: unknown; channel?: unknown };

    if (typeof target !== 'string' || (channel !== 'phone' && channel !== 'email')) {
      res.status(400).json({ error: 'Invalid OTP request parameters' });
      return;
    }

    const cleanTarget = target.trim();
    if (channel === 'phone' && !/^\+[1-9]\d{6,14}$/.test(cleanTarget)) {
      res.status(400).json({ error: 'Enter a valid international phone number (e.g. +14155552671)' });
      return;
    }
    if (channel === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanTarget)) {
      res.status(400).json({ error: 'Enter a valid email address' });
      return;
    }

    const code = String(crypto.randomInt(100000, 1000000));
    otpStore.set(uid, {
      hash: hashOtp(uid, cleanTarget, code),
      expiresAt: Date.now() + 5 * 60 * 1000,
      attempts: 0,
      target: cleanTarget,
    });

    // Real SMS delivery via Twilio when server secrets are configured
    const twilioSid = process.env.TWILIO_ACCOUNT_SID;
    const twilioToken = process.env.TWILIO_AUTH_TOKEN;
    const twilioFrom = process.env.TWILIO_FROM_NUMBER;

    if (channel === 'phone' && twilioSid && twilioToken && twilioFrom) {
      const params = new URLSearchParams({
        To: cleanTarget,
        From: twilioFrom,
        Body: `Your ANURAG CHAT verification code is ${code}. Valid for 5 minutes.`,
      });
      const auth = Buffer.from(`${twilioSid}:${twilioToken}`).toString('base64');
      const twilioResp = await fetch(
        `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(twilioSid)}/Messages.json`,
        {
          method: 'POST',
          headers: {
            Authorization: `Basic ${auth}`,
            'Content-Type': 'application/x-www-form-urlencoded',
          },
          body: params.toString(),
        }
      );
      if (!twilioResp.ok) {
        res.status(502).json({ error: 'SMS provider rejected delivery request' });
        return;
      }
      res.json({ sent: true, deliveryMode: 'sms', target: cleanTarget });
      return;
    }

    // When Twilio SMS is not configured, deliver OTP into the authenticated owner's ANURAG CHAT
    res.json({
      sent: true,
      deliveryMode: 'anurag_chat',
      target: cleanTarget,
      inAppOtpCode: code,
      previewCode: process.env.NODE_ENV === 'production' ? undefined : code,
    });
  } catch {
    res.status(500).json({ error: 'Could not generate OTP' });
  }
});

app.post('/api/otp/verify', requireAuth, (req: VerifiedRequest, res: Response) => {
  const uid = req.authUid!;
  const { target, code } = req.body as { target?: unknown; code?: unknown };

  if (typeof target !== 'string' || typeof code !== 'string' || !/^\d{6}$/.test(code.trim())) {
    res.status(400).json({ error: 'Enter a valid 6-digit verification code' });
    return;
  }

  const record = otpStore.get(uid);
  if (!record || record.target !== target.trim()) {
    res.status(400).json({ error: 'No active OTP challenge found for this contact' });
    return;
  }
  if (Date.now() > record.expiresAt) {
    otpStore.delete(uid);
    res.status(400).json({ error: 'Verification code expired. Request a new one.' });
    return;
  }
  if (record.attempts >= 5) {
    otpStore.delete(uid);
    res.status(429).json({ error: 'Too many invalid attempts. Request a new code.' });
    return;
  }

  record.attempts += 1;
  const candidateHash = hashOtp(uid, record.target, code.trim());
  const match = crypto.timingSafeEqual(Buffer.from(candidateHash), Buffer.from(record.hash));
  if (!match) {
    res.status(400).json({ error: 'Incorrect verification code' });
    return;
  }

  otpStore.delete(uid);
  res.json({ verified: true, target: record.target });
});

// --- Contact Creation OTP Service (delivers 6-digit OTP to App Owner's ANURAG CHAT) ---
const contactOtpStore = new Map<string, OtpRecord>();

app.post('/api/contact-otp/request', requireAuth, (req: VerifiedRequest, res: Response) => {
  const uid = req.authUid!;
  const { displayName, phone } = req.body as { displayName?: unknown; phone?: unknown };

  if (typeof displayName !== 'string' || !displayName.trim() || displayName.trim().length > 80) {
    res.status(400).json({ error: 'Enter a valid contact name' });
    return;
  }
  if (typeof phone !== 'string') {
    res.status(400).json({ error: 'Enter a valid phone number' });
    return;
  }
  const cleanPhone = phone.trim();
  const digits = cleanPhone.replace(/[^\d]/g, '');
  if (digits.length < 7 || digits.length > 15) {
    res.status(400).json({ error: 'Enter a valid phone number (7 to 15 digits)' });
    return;
  }

  const code = String(crypto.randomInt(100000, 1000000));
  contactOtpStore.set(uid, {
    hash: hashOtp(uid, cleanPhone, code),
    expiresAt: Date.now() + 5 * 60 * 1000,
    attempts: 0,
    target: cleanPhone,
  });

  res.json({
    sent: true,
    deliveryMode: 'anurag_chat',
    target: cleanPhone,
    displayName: displayName.trim(),
    inAppOtpCode: code,
  });
});

app.post('/api/contact-otp/verify', requireAuth, (req: VerifiedRequest, res: Response) => {
  const uid = req.authUid!;
  const { phone, code } = req.body as { phone?: unknown; code?: unknown };

  if (typeof phone !== 'string' || typeof code !== 'string' || !/^\d{6}$/.test(code.trim())) {
    res.status(400).json({ error: 'Enter a valid 6-digit OTP code' });
    return;
  }

  const record = contactOtpStore.get(uid);
  if (!record || record.target !== phone.trim()) {
    res.status(400).json({ error: 'No active contact OTP found for this phone number. Request a new OTP.' });
    return;
  }
  if (Date.now() > record.expiresAt) {
    contactOtpStore.delete(uid);
    res.status(400).json({ error: 'Contact OTP expired. Request a new one.' });
    return;
  }
  if (record.attempts >= 5) {
    contactOtpStore.delete(uid);
    res.status(429).json({ error: 'Too many invalid attempts. Request a new OTP.' });
    return;
  }

  record.attempts += 1;
  const candidateHash = hashOtp(uid, record.target, code.trim());
  const match = crypto.timingSafeEqual(Buffer.from(candidateHash), Buffer.from(record.hash));
  if (!match) {
    res.status(400).json({ error: 'Incorrect OTP code' });
    return;
  }

  contactOtpStore.delete(uid);
  res.json({ verified: true, target: record.target });
});

// --- Official WhatsApp Business Platform API (Meta Graph API) ---
app.get('/api/whatsapp/status', requireAuth, async (_req: VerifiedRequest, res: Response) => {
  const token = process.env.WHATSAPP_ACCESS_TOKEN?.trim();
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID?.trim();
  const businessId = process.env.WHATSAPP_BUSINESS_ACCOUNT_ID?.trim();

  if (!token || !phoneNumberId) {
    res.json({
      connected: false,
      authorized: false,
      mode: 'unconfigured',
      message:
        'WhatsApp Business Platform credentials are not configured. Set WHATSAPP_ACCESS_TOKEN and WHATSAPP_PHONE_NUMBER_ID in server environment secrets to authorize.',
    });
    return;
  }

  if (!/^\d{6,30}$/.test(phoneNumberId)) {
    res.json({
      connected: false,
      authorized: false,
      mode: 'invalid_config',
      message: 'Configured WHATSAPP_PHONE_NUMBER_ID format is invalid.',
    });
    return;
  }

  try {
    const graphResp = await fetch(
      `https://graph.facebook.com/v21.0/${encodeURIComponent(phoneNumberId)}?fields=display_phone_number,verified_name,quality_rating`,
      {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      }
    );
    if (!graphResp.ok) {
      res.json({
        connected: false,
        authorized: false,
        mode: 'unauthorized',
        message: 'Meta Graph API rejected authorization. Verify your WhatsApp access token and permissions.',
      });
      return;
    }
    const data = (await graphResp.json()) as {
      display_phone_number?: string;
      verified_name?: string;
      quality_rating?: string;
    };
    res.json({
      connected: true,
      authorized: true,
      mode: 'official_cloud_api',
      displayPhoneNumber: data.display_phone_number || null,
      verifiedName: data.verified_name || null,
      qualityRating: data.quality_rating || null,
      businessAccountIdConfigured: Boolean(businessId),
    });
  } catch {
    res.json({
      connected: false,
      authorized: false,
      mode: 'network_error',
      message: 'Unable to reach Meta WhatsApp Cloud API.',
    });
  }
});

app.post('/api/whatsapp/send', requireAuth, async (req: VerifiedRequest, res: Response) => {
  const token = process.env.WHATSAPP_ACCESS_TOKEN?.trim();
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID?.trim();

  if (!token || !phoneNumberId || !/^\d{6,30}$/.test(phoneNumberId)) {
    res.status(403).json({
      error:
        'WhatsApp Business Platform API is not authorized on this server. Use "Continue on WhatsApp" (wa.me) or native Android share instead.',
    });
    return;
  }

  const { to, message } = req.body as { to?: unknown; message?: unknown };
  if (typeof to !== 'string' || typeof message !== 'string') {
    res.status(400).json({ error: 'Recipient phone and message text are required' });
    return;
  }

  const cleanPhone = to.replace(/[^\d]/g, '');
  if (!/^\d{7,15}$/.test(cleanPhone)) {
    res.status(400).json({ error: 'Enter a valid WhatsApp recipient number with country code' });
    return;
  }
  const cleanMessage = message.trim();
  if (!cleanMessage || cleanMessage.length > 2000) {
    res.status(400).json({ error: 'Message must be between 1 and 2000 characters' });
    return;
  }

  try {
    const graphResp = await fetch(
      `https://graph.facebook.com/v21.0/${encodeURIComponent(phoneNumberId)}/messages`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          messaging_product: 'whatsapp',
          recipient_type: 'individual',
          to: cleanPhone,
          type: 'text',
          text: {
            preview_url: true,
            body: cleanMessage,
          },
        }),
      }
    );

    const payload = (await graphResp.json()) as {
      messages?: Array<{ id: string }>;
      error?: { message?: string };
    };

    if (!graphResp.ok) {
      res.status(graphResp.status).json({
        error: payload.error?.message || 'WhatsApp Business API refused the message',
      });
      return;
    }

    res.json({
      sent: true,
      messageId: payload.messages?.[0]?.id || null,
    });
  } catch {
    res.status(500).json({ error: 'Failed to contact WhatsApp Business Platform API' });
  }
});

app.get('/api/sms/status', requireAuth, (_req: VerifiedRequest, res: Response) => {
  const sid = process.env.TWILIO_ACCOUNT_SID?.trim();
  const token = process.env.TWILIO_AUTH_TOKEN?.trim();
  const from = process.env.TWILIO_FROM_NUMBER?.trim();
  const configured = Boolean(sid && token && from);
  res.json({
    configured,
    fromNumber: configured ? from : null,
  });
});

app.post('/api/sms/send', requireAuth, async (req: VerifiedRequest, res: Response) => {
  const sid = process.env.TWILIO_ACCOUNT_SID?.trim();
  const token = process.env.TWILIO_AUTH_TOKEN?.trim();
  const from = process.env.TWILIO_FROM_NUMBER?.trim();

  if (!sid || !token || !from) {
    res.status(403).json({
      error:
        'Server SMS gateway is not configured. Use the SMS app button or invite the other phone to ANURAG CHAT for free real-time messaging.',
    });
    return;
  }

  const { to, message } = req.body as { to?: unknown; message?: unknown };
  if (typeof to !== 'string' || typeof message !== 'string') {
    res.status(400).json({ error: 'Recipient phone number and message text are required' });
    return;
  }

  const normalizedTo = `+${to.replace(/[^\d]/g, '')}`;
  if (!/^\+[1-9]\d{6,14}$/.test(normalizedTo)) {
    res.status(400).json({ error: 'Enter a valid international phone number (e.g. +919876543210)' });
    return;
  }
  const cleanMsg = message.trim();
  if (!cleanMsg || cleanMsg.length > 1600) {
    res.status(400).json({ error: 'Message must be between 1 and 1600 characters' });
    return;
  }

  try {
    const params = new URLSearchParams({
      To: normalizedTo,
      From: from,
      Body: cleanMsg,
    });
    const authHeader = Buffer.from(`${sid}:${token}`).toString('base64');
    const twilioResp = await fetch(
      `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(sid)}/Messages.json`,
      {
        method: 'POST',
        headers: {
          Authorization: `Basic ${authHeader}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: params.toString(),
      }
    );
    const payload = (await twilioResp.json()) as { sid?: string; message?: string };
    if (!twilioResp.ok) {
      res.status(twilioResp.status).json({
        error: payload.message || 'SMS provider rejected the message',
      });
      return;
    }
    res.json({
      sent: true,
      sid: payload.sid || null,
      to: normalizedTo,
    });
  } catch {
    res.status(500).json({ error: 'Failed to contact SMS provider' });
  }
});

app.get('/api/health', (_req: Request, res: Response) => {
  res.json({ ok: true, app: 'ANURAG CHAT' });
});

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';
  const httpServer = http.createServer(app);

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const hmrDisabled = process.env.DISABLE_HMR === 'true';
    const vite = await createViteServer({
      server: {
        middlewareMode: { server: httpServer },
        hmr: hmrDisabled ? false : { server: httpServer },
        ws: hmrDisabled ? false : { server: httpServer },
      },
      plugins: hmrDisabled
        ? [
            {
              name: 'disable-vite-client-ws-when-hmr-disabled',
              transform(code, id) {
                if (id.includes('vite/dist/client/client.mjs')) {
                  const startMarker = 'const transport = normalizeModuleRunnerTransport(';
                  const endMarker = 'let willUnload = false;';
                  const startIdx = code.indexOf(startMarker);
                  const endIdx = code.indexOf(endMarker);
                  if (startIdx !== -1 && endIdx !== -1 && endIdx > startIdx) {
                    return (
                      code.slice(0, startIdx) +
                      'const transport = normalizeModuleRunnerTransport({ connect() {}, disconnect() {}, send() {} });' +
                      code.slice(endIdx)
                    );
                  }
                }
              },
            },
          ]
        : [],
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use('/api', (_req, res) => {
      res.status(404).json({ error: 'API route not found' });
    });
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`ANURAG CHAT server listening on port ${PORT}`);
  });
}

startServer();
