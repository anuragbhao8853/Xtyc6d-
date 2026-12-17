import { auth } from './firebase';
import { WhatsAppStatus } from '../types';

async function getIdToken(): Promise<string> {
  const user = auth.currentUser;
  if (!user) throw new Error('You must be signed in first');
  return user.getIdToken();
}

export async function uploadMediaFile(file: File | Blob, fileName: string): Promise<{
  url: string;
  name: string;
  size: number;
  mimeType: string;
}> {
  const token = await getIdToken();
  const dataBase64 = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read file'));
    reader.readAsDataURL(file);
  });

  const resp = await fetch('/api/media/upload', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      dataBase64,
      mimeType: file.type || 'application/octet-stream',
      fileName,
    }),
  });

  const json = (await resp.json()) as {
    url?: string;
    name?: string;
    size?: number;
    mimeType?: string;
    error?: string;
  };

  if (!resp.ok || !json.url) {
    throw new Error(json.error || 'Upload failed');
  }

  return {
    url: json.url,
    name: json.name || fileName,
    size: json.size || file.size,
    mimeType: json.mimeType || file.type,
  };
}

export async function requestOtpChallenge(
  target: string,
  channel: 'phone' | 'email'
): Promise<{
  sent: boolean;
  deliveryMode: string;
  previewCode?: string;
  inAppOtpCode?: string;
  target: string;
}> {
  const token = await getIdToken();
  const resp = await fetch('/api/otp/request', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ target, channel }),
  });
  const json = await resp.json();
  if (!resp.ok) {
    throw new Error((json as { error?: string }).error || 'Failed to send OTP');
  }
  return json as {
    sent: boolean;
    deliveryMode: string;
    previewCode?: string;
    inAppOtpCode?: string;
    target: string;
  };
}

export async function verifyOtpChallenge(
  target: string,
  code: string
): Promise<{ verified: boolean; target: string }> {
  const token = await getIdToken();
  const resp = await fetch('/api/otp/verify', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ target, code }),
  });
  const json = await resp.json();
  if (!resp.ok) {
    throw new Error((json as { error?: string }).error || 'OTP verification failed');
  }
  return json as { verified: boolean; target: string };
}

export async function requestContactOtpChallenge(
  displayName: string,
  phone: string
): Promise<{
  sent: boolean;
  deliveryMode: string;
  target: string;
  displayName: string;
  inAppOtpCode: string;
}> {
  const token = await getIdToken();
  const resp = await fetch('/api/contact-otp/request', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ displayName, phone }),
  });
  const json = await resp.json();
  if (!resp.ok) {
    throw new Error((json as { error?: string }).error || 'Failed to send contact OTP');
  }
  return json as {
    sent: boolean;
    deliveryMode: string;
    target: string;
    displayName: string;
    inAppOtpCode: string;
  };
}

export async function verifyContactOtpChallenge(
  phone: string,
  code: string
): Promise<{ verified: boolean; target: string }> {
  const token = await getIdToken();
  const resp = await fetch('/api/contact-otp/verify', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ phone, code }),
  });
  const json = await resp.json();
  if (!resp.ok) {
    throw new Error((json as { error?: string }).error || 'Contact OTP verification failed');
  }
  return json as { verified: boolean; target: string };
}

export async function fetchWhatsAppStatus(): Promise<WhatsAppStatus> {
  const token = await getIdToken();
  const resp = await fetch('/api/whatsapp/status', {
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });
  if (!resp.ok) {
    throw new Error('Could not check WhatsApp authorization status');
  }
  return (await resp.json()) as WhatsAppStatus;
}

export async function sendWhatsAppBusinessMessage(to: string, message: string): Promise<{
  sent: boolean;
  messageId: string | null;
}> {
  const token = await getIdToken();
  const resp = await fetch('/api/whatsapp/send', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ to, message }),
  });
  const json = await resp.json();
  if (!resp.ok) {
    throw new Error((json as { error?: string }).error || 'Failed to send via WhatsApp API');
  }
  return json as { sent: boolean; messageId: string | null };
}

export function buildWaMeLink(phoneNumber?: string, text?: string): string {
  const digits = (phoneNumber || '').replace(/[^\d]/g, '');
  const base = digits ? `https://wa.me/${digits}` : 'https://wa.me/';
  if (text && text.trim()) {
    return `${base}?text=${encodeURIComponent(text.trim())}`;
  }
  return base;
}

export function openContinueOnWhatsApp(phoneNumber?: string, text?: string) {
  const url = buildWaMeLink(phoneNumber, text);
  const link = document.createElement('a');
  link.href = url;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

export function openSmsComposer(phoneNumber: string, text?: string) {
  const phoneClean = phoneNumber.replace(/[^\d+]/g, '');
  const smsUrl =
    text && text.trim()
      ? `sms:${phoneClean}?body=${encodeURIComponent(text.trim())}`
      : `sms:${phoneClean}`;
  const link = document.createElement('a');
  link.href = smsUrl;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

export async function shareToWhatsAppNative(params: {
  title?: string;
  text?: string;
  url?: string;
  mediaUrl?: string;
  mediaName?: string;
}): Promise<'native' | 'wame'> {
  const absoluteMediaUrl =
    params.mediaUrl && params.mediaUrl.startsWith('/')
      ? `${window.location.origin}${params.mediaUrl}`
      : params.mediaUrl;

  const shareText = [params.text, absoluteMediaUrl].filter(Boolean).join('\n');

  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      const shareData: ShareData = {
        title: params.title || 'Shared from ANURAG CHAT',
        text: shareText || 'Shared from ANURAG CHAT',
        url: params.url || absoluteMediaUrl,
      };
      await navigator.share(shareData);
      return 'native';
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        return 'native';
      }
    }
  }

  openContinueOnWhatsApp(undefined, shareText || 'Hello from ANURAG CHAT!');
  return 'wame';
}

function openExternalLink(url: string) {
  const link = document.createElement('a');
  link.href = url;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

export async function shareMessageNative(params: {
  title?: string;
  text?: string;
  mediaUrl?: string;
}): Promise<'native' | 'copied'> {
  const absoluteMediaUrl =
    params.mediaUrl && params.mediaUrl.startsWith('/')
      ? `${window.location.origin}${params.mediaUrl}`
      : params.mediaUrl;

  const combinedText = [params.text, absoluteMediaUrl].filter(Boolean).join('\n').trim();

  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      await navigator.share({
        title: params.title || 'Shared from ANURAG CHAT',
        text: combinedText || 'Shared from ANURAG CHAT',
        ...(absoluteMediaUrl ? { url: absoluteMediaUrl } : {}),
      });
      return 'native';
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        return 'native';
      }
    }
  }

  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText && combinedText) {
    await navigator.clipboard.writeText(combinedText);
  }
  return 'copied';
}

export async function shareToInstagram(params: {
  text?: string;
  mediaUrl?: string;
}): Promise<'native' | 'copied'> {
  const absoluteMediaUrl =
    params.mediaUrl && params.mediaUrl.startsWith('/')
      ? `${window.location.origin}${params.mediaUrl}`
      : params.mediaUrl;
  const combinedText = [params.text, absoluteMediaUrl].filter(Boolean).join('\n').trim();

  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText && combinedText) {
    await navigator.clipboard.writeText(combinedText).catch(() => {});
  }

  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      await navigator.share({
        title: 'Share to Instagram',
        text: combinedText || 'Shared from ANURAG CHAT',
        ...(absoluteMediaUrl ? { url: absoluteMediaUrl } : {}),
      });
      return 'native';
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        return 'native';
      }
    }
  }

  openExternalLink('https://www.instagram.com/direct/inbox/');
  return 'copied';
}

export async function shareToFacebook(params: {
  text?: string;
  mediaUrl?: string;
}): Promise<'native' | 'opened'> {
  const absoluteMediaUrl =
    params.mediaUrl && params.mediaUrl.startsWith('/')
      ? `${window.location.origin}${params.mediaUrl}`
      : params.mediaUrl;
  const shareUrl = absoluteMediaUrl || window.location.origin;
  const quote = params.text?.trim() || 'Shared from ANURAG CHAT';

  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      await navigator.share({
        title: 'Share to Facebook',
        text: quote,
        url: shareUrl,
      });
      return 'native';
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        return 'native';
      }
    }
  }

  openExternalLink(
    `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(shareUrl)}&quote=${encodeURIComponent(quote)}`
  );
  return 'opened';
}

export async function fetchSmsStatus(): Promise<{ configured: boolean; fromNumber: string | null }> {
  const token = await getIdToken();
  const resp = await fetch('/api/sms/status', {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!resp.ok) return { configured: false, fromNumber: null };
  return (await resp.json()) as { configured: boolean; fromNumber: string | null };
}

export async function sendDirectSms(
  to: string,
  message: string
): Promise<{ sent: boolean; sid: string | null; to: string }> {
  const token = await getIdToken();
  const resp = await fetch('/api/sms/send', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ to, message }),
  });
  const json = (await resp.json()) as { sent?: boolean; sid?: string | null; to?: string; error?: string };
  if (!resp.ok || !json.sent) {
    throw new Error(json.error || 'Could not send SMS');
  }
  return { sent: true, sid: json.sid || null, to: json.to || to };
}

export async function shareAppInviteToPhone(
  contactName: string,
  phoneNumber?: string
): Promise<'native' | 'copied'> {
  const appUrl = window.location.origin;
  const inviteText = `Hi ${contactName}, join me on ANURAG CHAT and link your phone number (${phoneNumber || 'your mobile'}) so we can chat directly: ${appUrl}`;

  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      await navigator.share({
        title: 'Join me on ANURAG CHAT',
        text: inviteText,
        url: appUrl,
      });
      return 'native';
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        return 'native';
      }
    }
  }

  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(inviteText);
  }
  return 'copied';
}

