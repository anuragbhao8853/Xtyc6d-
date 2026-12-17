const KEY_STORAGE_PREFIX = 'anurag_e2ee_v1_';

interface StoredKeyBundle {
  publicJwk: JsonWebKey;
  privateJwk: JsonWebKey;
}

function toBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function fromBase64(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export async function ensureUserKeyPair(uid: string): Promise<{
  publicKeyJwkString: string;
  privateKey: CryptoKey;
  publicKey: CryptoKey;
}> {
  const storageKey = `${KEY_STORAGE_PREFIX}${uid}`;
  const existingRaw = localStorage.getItem(storageKey);

  if (existingRaw) {
    try {
      const parsed = JSON.parse(existingRaw) as StoredKeyBundle;
      const publicKey = await crypto.subtle.importKey(
        'jwk',
        parsed.publicJwk,
        { name: 'ECDH', namedCurve: 'P-256' },
        true,
        []
      );
      const privateKey = await crypto.subtle.importKey(
        'jwk',
        parsed.privateJwk,
        { name: 'ECDH', namedCurve: 'P-256' },
        true,
        ['deriveKey']
      );
      return {
        publicKeyJwkString: JSON.stringify(parsed.publicJwk),
        privateKey,
        publicKey,
      };
    } catch {
      // Regenerate if local key storage was corrupted
    }
  }

  const keyPair = await crypto.subtle.generateKey(
    { name: 'ECDH', namedCurve: 'P-256' },
    true,
    ['deriveKey']
  );

  const publicJwk = await crypto.subtle.exportKey('jwk', keyPair.publicKey);
  const privateJwk = await crypto.subtle.exportKey('jwk', keyPair.privateKey);
  localStorage.setItem(storageKey, JSON.stringify({ publicJwk, privateJwk }));

  return {
    publicKeyJwkString: JSON.stringify(publicJwk),
    privateKey: keyPair.privateKey,
    publicKey: keyPair.publicKey,
  };
}

export async function deriveSharedAesKey(
  myUid: string,
  peerPublicKeyJwkString: string
): Promise<CryptoKey> {
  const { privateKey } = await ensureUserKeyPair(myUid);
  const peerJwk = JSON.parse(peerPublicKeyJwkString) as JsonWebKey;
  const peerPublicKey = await crypto.subtle.importKey(
    'jwk',
    peerJwk,
    { name: 'ECDH', namedCurve: 'P-256' },
    true,
    []
  );

  return crypto.subtle.deriveKey(
    { name: 'ECDH', public: peerPublicKey },
    privateKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

export async function encryptE2EEText(
  plaintext: string,
  myUid: string,
  peerPublicKeyJwkString: string
): Promise<string> {
  const aesKey = await deriveSharedAesKey(myUid, peerPublicKeyJwkString);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encoded = new TextEncoder().encode(plaintext);
  const ciphertext = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, aesKey, encoded);

  return JSON.stringify({
    v: 1,
    alg: 'ECDH-P256-AES256-GCM',
    iv: toBase64(iv),
    ct: toBase64(new Uint8Array(ciphertext)),
  });
}

export async function decryptE2EEText(
  payloadString: string,
  myUid: string,
  peerPublicKeyJwkString: string
): Promise<string> {
  const parsed = JSON.parse(payloadString) as { iv: string; ct: string };
  const aesKey = await deriveSharedAesKey(myUid, peerPublicKeyJwkString);
  const iv = fromBase64(parsed.iv);
  const ct = fromBase64(parsed.ct);
  const plainBuf = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: iv as BufferSource },
    aesKey,
    ct as BufferSource
  );
  return new TextDecoder().decode(plainBuf);
}

export async function computeSafetyFingerprint(
  jwkA: string,
  jwkB: string
): Promise<string> {
  const sorted = [jwkA, jwkB].sort().join('|');
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(sorted));
  const bytes = Array.from(new Uint8Array(digest)).slice(0, 12);
  return bytes
    .map((b) => String(b).padStart(3, '0'))
    .join(' ')
    .match(/.{1,16}/g)
    ?.join('\n') || '';
}

export async function encryptBackupPayload(
  plainJson: string,
  passphrase: string
): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(passphrase),
    'PBKDF2',
    false,
    ['deriveKey']
  );
  const aesKey = await crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations: 100000, hash: 'SHA-256' },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt']
  );
  const ct = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    aesKey,
    new TextEncoder().encode(plainJson)
  );
  return JSON.stringify({
    v: 1,
    salt: toBase64(salt),
    iv: toBase64(iv),
    ct: toBase64(new Uint8Array(ct)),
  });
}

export async function decryptBackupPayload(
  encryptedString: string,
  passphrase: string
): Promise<string> {
  const parsed = JSON.parse(encryptedString) as { salt: string; iv: string; ct: string };
  const salt = fromBase64(parsed.salt);
  const iv = fromBase64(parsed.iv);
  const ct = fromBase64(parsed.ct);
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(passphrase),
    'PBKDF2',
    false,
    ['deriveKey']
  );
  const aesKey = await crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: salt as BufferSource,
      iterations: 100000,
      hash: 'SHA-256',
    },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['decrypt']
  );
  const plainBuf = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: iv as BufferSource },
    aesKey,
    ct as BufferSource
  );
  return new TextDecoder().decode(plainBuf);
}

export async function hashLookupValue(kind: 'phone' | 'email', rawValue: string): Promise<string> {
  const normalized =
    kind === 'phone'
      ? rawValue.replace(/[^\d]/g, '')
      : rawValue.trim().toLowerCase();
  if (!normalized) return '';
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(`anurag_lookup_v1:${kind}:${normalized}`)
  );
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function hashPhoneCandidates(rawPhone: string): Promise<string[]> {
  const digits = rawPhone.replace(/[^\d]/g, '');
  if (digits.length < 7) return [];
  const variants = [digits];
  if (digits.length > 10) {
    variants.push(digits.slice(-10));
  }
  const hashes = await Promise.all(variants.map((v) => hashLookupValue('phone', v)));
  return Array.from(new Set(hashes.filter(Boolean)));
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function hashOwnerPin(
  uid: string,
  pin: string,
  existingSaltHex?: string
): Promise<{ salt: string; hash: string }> {
  const salt =
    existingSaltHex || bytesToHex(crypto.getRandomValues(new Uint8Array(16)));
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(`anurag_owner_lock_v1:${uid}:${salt}:${pin}`)
  );
  return {
    salt,
    hash: bytesToHex(new Uint8Array(digest)),
  };
}

export async function verifyOwnerPin(
  uid: string,
  pin: string,
  salt: string,
  expectedHash: string
): Promise<boolean> {
  const { hash } = await hashOwnerPin(uid, pin, salt);
  if (hash.length !== expectedHash.length) return false;
  let diff = 0;
  for (let i = 0; i < hash.length; i += 1) {
    diff |= hash.charCodeAt(i) ^ expectedHash.charCodeAt(i);
  }
  return diff === 0;
}
