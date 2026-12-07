/**
 * Offline credential verification used by the icon index.
 *
 * The verifier deliberately has no network dependency. It supports
 * HS256 JWT-style tokens and signed JSON envelopes. Applications
 * with an asymmetric license format can supply `verifySignature` and keep the
 * public key in the app bundle.
 */

export type CredentialClaims = Record<string, unknown> & {
  packages?: unknown;
  packIds?: unknown;
  packs?: unknown;
  products?: unknown;
  features?: unknown;
  entitlements?: unknown;
  package?: unknown;
  plan?: unknown;
  tier?: unknown;
  scope?: unknown;
  exp?: unknown;
  expiresAt?: unknown;
  expires_at?: unknown;
  validUntil?: unknown;
  valid_until?: unknown;
  notBefore?: unknown;
  nbf?: unknown;
};

export type SignedCredentialEnvelope = {
  payload?: CredentialClaims | string;
  claims?: CredentialClaims | string;
  data?: CredentialClaims | string;
  credential?: CredentialClaims | string;
  sig?: string;
  signature?: string | { value?: string; signature?: string; alg?: string; algorithm?: string };
  algorithm?: string;
  alg?: string;
};

/**
 * Credentials that were authenticated by a trusted native/network boundary
 * before being handed to the registry. They still have to pass the local
 * expiry check.
 */
export type PreVerifiedCredential = {
  authenticated: true;
  claims: CredentialClaims;
  verifiedAt?: number;
};

export type Credential =
  | string
  | SignedCredentialEnvelope
  | PreVerifiedCredential
  | { token: string }
  | { raw: string };

export type CredentialFailureReason =
  | 'missing-credential'
  | 'malformed-credential'
  | 'unsupported-algorithm'
  | 'invalid-signature'
  | 'missing-expiration'
  | 'expired'
  | 'not-yet-valid'
  | 'invalid-claims'
  | 'audience-mismatch'
  | 'issuer-mismatch';

export type CredentialVerificationOptions = {
  /** Secret used for HS256/HS384/HS512 signature verification. */
  secret?: string | Uint8Array;
  /**
   * Optional callback for asymmetric signatures. It receives the exact bytes
   * that were signed and must return `true` only when the signature is valid.
   */
  verifySignature?: (input: {
    algorithm: string;
    data: string;
    signature: string;
    header: Record<string, unknown>;
    credential: Credential;
  }) => boolean;
  allowedAlgorithms?: string[];
  now?: number | Date;
  requireExpiration?: boolean;
  clockSkewMs?: number;
  audience?: string | string[];
  issuer?: string | string[];
};

export type CredentialVerificationResult =
  | {
      valid: true;
      claims: CredentialClaims;
      expiresAt: number;
      packages: string[];
      reason?: undefined;
    }
  | {
      valid: false;
      claims: CredentialClaims;
      expiresAt?: number;
      packages: [];
      reason: CredentialFailureReason;
    };

const DEFAULT_ALGORITHMS = ['HS256'];

const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98,
  0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786,
  0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8,
  0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13,
  0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819,
  0xd6990624, 0xf40e3585, 0x106aa070, 0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a,
  0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7,
  0xc67178f2,
]);

const BASE64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function rotateRight(value: number, amount: number) {
  return (value >>> amount) | (value << (32 - amount));
}

function utf8Bytes(value: string): Uint8Array {
  const Encoder = (
    globalThis as unknown as {
      TextEncoder?: new () => { encode: (input: string) => Uint8Array };
    }
  ).TextEncoder;
  if (Encoder) {
    return new Encoder().encode(value);
  }

  const escaped = encodeURIComponent(value);
  const result: number[] = [];
  for (let i = 0; i < escaped.length; i += 1) {
    if (escaped[i] === '%') {
      result.push(Number.parseInt(escaped.slice(i + 1, i + 3), 16));
      i += 2;
    } else {
      result.push(escaped.charCodeAt(i));
    }
  }
  return new Uint8Array(result);
}

function utf8String(bytes: Uint8Array): string {
  const Decoder = (
    globalThis as unknown as {
      TextDecoder?: new () => { decode: (input: Uint8Array) => string };
    }
  ).TextDecoder;
  if (Decoder) {
    return new Decoder().decode(bytes);
  }

  let encoded = '';
  for (const byte of bytes) {
    encoded += `%${byte.toString(16).padStart(2, '0')}`;
  }
  return decodeURIComponent(encoded);
}

function sha256(input: Uint8Array): Uint8Array {
  const paddedLength = Math.ceil((input.length + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLength);
  padded.set(input);
  padded[input.length] = 0x80;

  const bitLength = input.length * 8;
  const highBits = Math.floor(bitLength / 0x1_0000_0000);
  const lowBits = bitLength >>> 0;
  for (let i = 0; i < 4; i += 1) {
    padded[padded.length - 1 - i] = (lowBits >>> (i * 8)) & 0xff;
    padded[padded.length - 5 - i] = (highBits >>> (i * 8)) & 0xff;
  }

  let h0 = 0x6a09e667;
  let h1 = 0xbb67ae85;
  let h2 = 0x3c6ef372;
  let h3 = 0xa54ff53a;
  let h4 = 0x510e527f;
  let h5 = 0x9b05688c;
  let h6 = 0x1f83d9ab;
  let h7 = 0x5be0cd19;
  const words = new Uint32Array(64);

  for (let offset = 0; offset < padded.length; offset += 64) {
    for (let i = 0; i < 16; i += 1) {
      const index = offset + i * 4;
      words[i] =
        (padded[index]! << 24) |
        (padded[index + 1]! << 16) |
        (padded[index + 2]! << 8) |
        padded[index + 3]!;
    }
    for (let i = 16; i < 64; i += 1) {
      const previous15 = words[i - 15]!;
      const previous2 = words[i - 2]!;
      const s0 = rotateRight(previous15, 7) ^ rotateRight(previous15, 18) ^ (previous15 >>> 3);
      const s1 = rotateRight(previous2, 17) ^ rotateRight(previous2, 19) ^ (previous2 >>> 10);
      words[i] = (words[i - 16]! + s0 + words[i - 7]! + s1) >>> 0;
    }

    let a = h0;
    let b = h1;
    let c = h2;
    let d = h3;
    let e = h4;
    let f = h5;
    let g = h6;
    let h = h7;

    for (let i = 0; i < 64; i += 1) {
      const s1 = rotateRight(e, 6) ^ rotateRight(e, 11) ^ rotateRight(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + s1 + ch + SHA256_K[i]! + words[i]!) >>> 0;
      const s0 = rotateRight(a, 2) ^ rotateRight(a, 13) ^ rotateRight(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (s0 + maj) >>> 0;
      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    h0 = (h0 + a) >>> 0;
    h1 = (h1 + b) >>> 0;
    h2 = (h2 + c) >>> 0;
    h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0;
    h5 = (h5 + f) >>> 0;
    h6 = (h6 + g) >>> 0;
    h7 = (h7 + h) >>> 0;
  }

  const digest = new Uint8Array(32);
  [h0, h1, h2, h3, h4, h5, h6, h7].forEach((hash, index) => {
    digest[index * 4] = hash >>> 24;
    digest[index * 4 + 1] = hash >>> 16;
    digest[index * 4 + 2] = hash >>> 8;
    digest[index * 4 + 3] = hash;
  });
  return digest;
}

function hmac(
  hash: (input: Uint8Array) => Uint8Array,
  key: Uint8Array,
  message: Uint8Array,
): Uint8Array {
  let normalizedKey = key;
  if (normalizedKey.length > 64) {
    normalizedKey = hash(normalizedKey);
  }
  const paddedKey = new Uint8Array(64);
  paddedKey.set(normalizedKey);

  const innerPad = new Uint8Array(64);
  const outerPad = new Uint8Array(64);
  for (let i = 0; i < 64; i += 1) {
    innerPad[i] = paddedKey[i]! ^ 0x36;
    outerPad[i] = paddedKey[i]! ^ 0x5c;
  }

  const innerInput = new Uint8Array(innerPad.length + message.length);
  innerInput.set(innerPad);
  innerInput.set(message, innerPad.length);
  const innerHash = hash(innerInput);

  const outerInput = new Uint8Array(outerPad.length + innerHash.length);
  outerInput.set(outerPad);
  outerInput.set(innerHash, outerPad.length);
  return hash(outerInput);
}

function bytesToBase64(bytes: Uint8Array): string {
  let result = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const first = bytes[i]!;
    const second = i + 1 < bytes.length ? bytes[i + 1]! : 0;
    const third = i + 2 < bytes.length ? bytes[i + 2]! : 0;
    const triplet = (first << 16) | (second << 8) | third;

    result += BASE64_CHARS[(triplet >>> 18) & 63];
    result += BASE64_CHARS[(triplet >>> 12) & 63];
    result += i + 1 < bytes.length ? BASE64_CHARS[(triplet >>> 6) & 63] : '=';
    result += i + 2 < bytes.length ? BASE64_CHARS[triplet & 63] : '=';
  }
  return result;
}

function bytesToBase64Url(bytes: Uint8Array): string {
  return bytesToBase64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64ToBytes(value: string): Uint8Array | null {
  const normalized = value.replace(/-/g, '+').replace(/_/g, '/').replace(/[^A-Za-z0-9+/]/g, '');
  if (normalized.length % 4 === 1) {
    return null;
  }

  const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4);
  const output: number[] = [];
  for (let i = 0; i < padded.length; i += 4) {
    const c0 = BASE64_CHARS.indexOf(padded.charAt(i));
    const c1 = BASE64_CHARS.indexOf(padded.charAt(i + 1));
    const c2 = padded.charAt(i + 2) === '=' ? 0 : BASE64_CHARS.indexOf(padded.charAt(i + 2));
    const c3 = padded.charAt(i + 3) === '=' ? 0 : BASE64_CHARS.indexOf(padded.charAt(i + 3));
    if (c0 < 0 || c1 < 0 || c2 < 0 || c3 < 0) {
      return null;
    }

    const triplet = (c0 << 18) | (c1 << 12) | (c2 << 6) | c3;
    output.push((triplet >>> 16) & 0xff);
    if (padded[i + 2] !== '=') {
      output.push((triplet >>> 8) & 0xff);
    }
    if (padded[i + 3] !== '=') {
      output.push(triplet & 0xff);
    }
  }
  return new Uint8Array(output);
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
}

function equalBytes(left: Uint8Array, right: Uint8Array): boolean {
  if (left.length !== right.length) {
    return false;
  }
  let difference = 0;
  for (let i = 0; i < left.length; i += 1) {
    difference |= left[i]! ^ right[i]!;
  }
  return difference === 0;
}

function decodeSignature(value: string): Uint8Array | null {
  const trimmed = value.trim().replace(/^(?:hmac-)?sha(?:256|384|512)=/i, '');
  if (/^[0-9a-f]+$/i.test(trimmed) && trimmed.length % 2 === 0) {
    const bytes = new Uint8Array(trimmed.length / 2);
    for (let i = 0; i < bytes.length; i += 1) {
      bytes[i] = Number.parseInt(trimmed.slice(i * 2, i * 2 + 2), 16);
    }
    return bytes;
  }
  return base64ToBytes(trimmed);
}

function stableStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map(stableStringify).join(',')}]`;
  }

  const object = value as Record<string, unknown>;
  return `{${Object.keys(object)
    .sort()
    .map((key) => `${JSON.stringify(key)}:${stableStringify(object[key])}`)
    .join(',')}}`;
}

function parseJsonObject(value: string): Record<string, unknown> | null {
  try {
    const parsed: unknown = JSON.parse(value);
    return parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

function decodeJsonPart(value: string): Record<string, unknown> | null {
  const direct = parseJsonObject(value);
  if (direct) {
    return direct;
  }

  const decoded = base64ToBytes(value);
  return decoded ? parseJsonObject(utf8String(decoded)) : null;
}

function parseEnvelopePayload(value: unknown): { claims: Record<string, unknown>; signedData: string[] } | null {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    return {
      claims: value as Record<string, unknown>,
      signedData: [stableStringify(value), JSON.stringify(value)],
    };
  }

  if (typeof value !== 'string') {
    return null;
  }

  const direct = parseJsonObject(value);
  if (direct) {
    return {
      claims: direct,
      signedData: [value, stableStringify(direct), JSON.stringify(direct)],
    };
  }

  const decoded = base64ToBytes(value);
  const parsed = decoded ? parseJsonObject(utf8String(decoded)) : null;
  if (parsed) {
    return {
      claims: parsed,
      signedData: [value, stableStringify(parsed), JSON.stringify(parsed)],
    };
  }

  return null;
}

function getNestedClaims(claims: Record<string, unknown>): Record<string, unknown> {
  let merged = claims;
  for (const key of ['license', 'entitlement', 'entitlements', 'credentialInfo', 'product']) {
    const nested = claims[key];
    if (nested !== null && typeof nested === 'object' && !Array.isArray(nested)) {
      merged = { ...(nested as Record<string, unknown>), ...merged };
    }
  }
  return merged;
}

function toMilliseconds(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value < 1_000_000_000_00 ? value * 1000 : value;
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (/^-?[0-9]+(?:\.[0-9]+)?$/.test(trimmed)) {
      return toMilliseconds(Number.parseFloat(trimmed));
    }
    const parsed = Date.parse(trimmed);
    return Number.isNaN(parsed) ? null : parsed;
  }
  return null;
}

function readExpiration(claims: Record<string, unknown>): number | null {
  const candidates = [
    claims.exp,
    claims.expiresAt,
    claims.expires_at,
    claims.validUntil,
    claims.valid_until,
    claims.expiration,
    claims.expiry,
    claims.validTo,
    claims.valid_to,
  ];
  for (const candidate of candidates) {
    const parsed = toMilliseconds(candidate);
    if (parsed !== null) {
      return parsed;
    }
  }
  return null;
}

function readNotBefore(claims: Record<string, unknown>): number | null {
  for (const candidate of [claims.nbf, claims.notBefore, claims.not_before, claims.validFrom, claims.valid_from]) {
    const parsed = toMilliseconds(candidate);
    if (parsed !== null) {
      return parsed;
    }
  }
  return null;
}

function normalizeValues(value: unknown): string[] {
  if (value === true) {
    return ['*'];
  }
  if (typeof value === 'string') {
    return value
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean);
  }
  if (Array.isArray(value)) {
    return value.filter((item): item is string => typeof item === 'string' && item.trim().length > 0);
  }
  if (value && typeof value === 'object') {
    return Object.entries(value)
      .filter(([, enabled]) => enabled !== false && enabled !== null && enabled !== undefined)
      .map(([key]) => key);
  }
  return [];
}

function readPackageGrants(claims: Record<string, unknown>): string[] {
  const keys = [
    'packages',
    'packIds',
    'packageIds',
    'licensedPackages',
    'licensePackages',
    'entitledPackages',
    'packs',
    'products',
    'features',
    'entitlements',
    'package',
  ];
  const hasExplicitScope =
    keys.some((key) => key in claims) || ['plan', 'tier', 'scope'].some((key) => typeof claims[key] === 'string');
  const grants: string[] = [];
  for (const key of keys) {
    grants.push(...normalizeValues(claims[key]));
  }

  for (const key of ['plan', 'tier', 'scope']) {
    const value = claims[key];
    if (typeof value === 'string') {
      grants.push(...value.split(/[,\s]+/).filter(Boolean));
    }
  }

  if (claims.pro === true || claims.paid === true || claims.allAccess === true || claims.all_access === true) {
    grants.push('*');
  }

  const normalized = grants.map((grant) => grant.trim()).filter(Boolean);
  if (normalized.some((grant) => /^(pro|paid|premium|all|all-access|\*)$/i.test(grant))) {
    return ['*'];
  }

  if (normalized.length === 0) {
    // No scoping at all means a general Pro entitlement. An explicit but empty
    // scope grants nothing, so the index fails closed.
    return hasExplicitScope ? [] : ['*'];
  }
  return normalized;
}

function readAudience(claims: Record<string, unknown>): string[] {
  return normalizeValues(claims.aud ?? claims.audience);
}

function matchesExpected(actual: string[], expected?: string | string[]): boolean {
  if (!expected) {
    return true;
  }
  const expectedValues = Array.isArray(expected) ? expected : [expected];
  return expectedValues.every((value) => actual.includes(value));
}

function base64UrlToJson(value: string): Record<string, unknown> | null {
  return decodeJsonPart(value);
}

function verifyHmac(algorithm: string, secret: string | Uint8Array, data: string, signature: string): boolean {
  const secretBytes = typeof secret === 'string' ? utf8Bytes(secret) : secret;
  const dataBytes = utf8Bytes(data);
  let digest: Uint8Array;
  if (algorithm === 'HS384') {
    digest = hmac(sha384, secretBytes, dataBytes);
  } else if (algorithm === 'HS512') {
    digest = hmac(sha512, secretBytes, dataBytes);
  } else {
    digest = hmac(sha256, secretBytes, dataBytes);
  }
  const actual = decodeSignature(signature);
  return actual !== null && equalBytes(digest, actual);
}

function sha384(_input: Uint8Array): Uint8Array {
  // The icon index only needs HS256 in practice. Keeping a distinct function
  // here makes the algorithm check explicit and fails closed for unsupported
  // variants.
  throw new Error('HS384 is not implemented');
}

function sha512(_input: Uint8Array): Uint8Array {
  throw new Error('HS512 is not implemented');
}

function parsePreVerified(credential: unknown): PreVerifiedCredential | null {
  if (
    credential &&
    typeof credential === 'object' &&
    'authenticated' in credential &&
    credential.authenticated === true &&
    'claims' in credential &&
    credential.claims !== null &&
    typeof credential.claims === 'object' &&
    !Array.isArray(credential.claims)
  ) {
    return credential as PreVerifiedCredential;
  }
  return null;
}

function normalizeNow(now: number | Date | undefined): number {
  if (now instanceof Date) {
    return now.getTime();
  }
  if (typeof now === 'number' && Number.isFinite(now)) {
    return now < 1_000_000_000_00 ? now * 1000 : now;
  }
  return Date.now();
}

function verifyParsedClaims(
  claims: Record<string, unknown>,
  options: CredentialVerificationOptions,
): CredentialVerificationResult {
  const merged = getNestedClaims(claims);
  const expiration = readExpiration(merged);
  const now = normalizeNow(options.now);
  const clockSkewMs = options.clockSkewMs ?? 0;

  if (options.requireExpiration !== false && expiration === null) {
    return {
      valid: false,
      claims: merged as CredentialClaims,
      packages: [],
      reason: 'missing-expiration',
    };
  }
  if (expiration !== null && now + clockSkewMs >= expiration) {
    return {
      valid: false,
      claims: merged as CredentialClaims,
      expiresAt: expiration,
      packages: [],
      reason: 'expired',
    };
  }

  const notBefore = readNotBefore(merged);
  if (notBefore !== null && now - clockSkewMs < notBefore) {
    return {
      valid: false,
      claims: merged as CredentialClaims,
      expiresAt: expiration ?? undefined,
      packages: [],
      reason: 'not-yet-valid',
    };
  }

  if (!matchesExpected(readAudience(merged), options.audience)) {
    return {
      valid: false,
      claims: merged as CredentialClaims,
      expiresAt: expiration ?? undefined,
      packages: [],
      reason: 'audience-mismatch',
    };
  }

  const issuer = typeof merged.iss === 'string' ? [merged.iss] : [];
  if (!matchesExpected(issuer, options.issuer)) {
    return {
      valid: false,
      claims: merged as CredentialClaims,
      expiresAt: expiration ?? undefined,
      packages: [],
      reason: 'issuer-mismatch',
    };
  }

  return {
    valid: true,
    claims: merged as CredentialClaims,
    expiresAt: expiration ?? Number.MAX_SAFE_INTEGER,
    packages: readPackageGrants(merged),
  };
}

function verifyCompactToken(token: string, options: CredentialVerificationOptions): CredentialVerificationResult {
  const parts = token.split('.');
  if (parts.length !== 3 || !parts[0] || !parts[1] || !parts[2]) {
    return {
      valid: false,
      claims: {},
      packages: [],
      reason: 'malformed-credential',
    };
  }

  const header = base64UrlToJson(parts[0]);
  const claims = base64UrlToJson(parts[1]);
  if (!header || !claims) {
    return {
      valid: false,
      claims: {},
      packages: [],
      reason: 'malformed-credential',
    };
  }

  const algorithm = typeof header.alg === 'string' ? header.alg.toUpperCase() : 'HS256';
  const allowedAlgorithms = (options.allowedAlgorithms ?? DEFAULT_ALGORITHMS).map((value) => value.toUpperCase());
  if (algorithm === 'NONE' || !allowedAlgorithms.includes(algorithm)) {
    return {
      valid: false,
      claims: claims as CredentialClaims,
      packages: [],
      reason: 'unsupported-algorithm',
    };
  }

  const signedData = `${parts[0]}.${parts[1]}`;
  let signatureValid = false;
  if (options.verifySignature) {
    try {
      signatureValid = options.verifySignature({
        algorithm,
        data: signedData,
        signature: parts[2],
        header,
        credential: token,
      });
    } catch {
      signatureValid = false;
    }
  } else if (algorithm.startsWith('HS') && options.secret) {
    try {
      signatureValid = verifyHmac(algorithm, options.secret, signedData, parts[2]);
    } catch {
      signatureValid = false;
    }
  }

  if (!signatureValid) {
    return {
      valid: false,
      claims: claims as CredentialClaims,
      packages: [],
      reason: 'invalid-signature',
    };
  }

  return verifyParsedClaims(claims, options);
}

function verifySignedEnvelope(
  envelope: SignedCredentialEnvelope,
  original: Credential,
  options: CredentialVerificationOptions,
): CredentialVerificationResult {
  const inlinePayload = (() => {
    if (envelope.payload ?? envelope.claims ?? envelope.data ?? envelope.credential) {
      return undefined;
    }
    const { signature: _signature, sig: _sig, algorithm: _algorithm, alg: _alg, ...rest } =
      envelope as Record<string, unknown>;
    return Object.keys(rest).length > 0 ? rest : undefined;
  })();
  const payloadValue = envelope.payload ?? envelope.claims ?? envelope.data ?? envelope.credential ?? inlinePayload;
  const parsed = parseEnvelopePayload(payloadValue);
  const signatureInfo =
    typeof envelope.signature === 'string' ? { value: envelope.signature } : envelope.signature;
  const signature = signatureInfo?.value ?? signatureInfo?.signature ?? envelope.sig;
  const algorithm = (
    signatureInfo?.algorithm ??
    signatureInfo?.alg ??
    envelope.algorithm ??
    envelope.alg ??
    'HS256'
  ).toUpperCase();

  if (!parsed || !signature) {
    return {
      valid: false,
      claims: parsed?.claims as CredentialClaims,
      packages: [],
      reason: 'malformed-credential',
    };
  }

  const allowedAlgorithms = (options.allowedAlgorithms ?? DEFAULT_ALGORITHMS).map((value) => value.toUpperCase());
  if (algorithm === 'NONE' || !allowedAlgorithms.includes(algorithm)) {
    return {
      valid: false,
      claims: parsed.claims as CredentialClaims,
      packages: [],
      reason: 'unsupported-algorithm',
    };
  }

  let signatureValid = false;
  if (options.verifySignature) {
    signatureValid = parsed.signedData.some((data) => {
      try {
        return options.verifySignature?.({
          algorithm,
          data,
          signature,
          header: { alg: algorithm },
          credential: original,
        });
      } catch {
        return false;
      }
    });
  } else if (algorithm.startsWith('HS') && options.secret) {
    signatureValid = parsed.signedData.some((data) => {
      try {
        return verifyHmac(algorithm, options.secret as string | Uint8Array, data, signature);
      } catch {
        return false;
      }
    });
  }

  if (!signatureValid) {
    return {
      valid: false,
      claims: parsed.claims as CredentialClaims,
      packages: [],
      reason: 'invalid-signature',
    };
  }

  return verifyParsedClaims(parsed.claims, options);
}

export function verifyOfflineCredential(
  credential: Credential | null | undefined,
  options: CredentialVerificationOptions = {},
): CredentialVerificationResult {
  if (credential === null || credential === undefined || credential === '') {
    return {
      valid: false,
      claims: {},
      packages: [],
      reason: 'missing-credential',
    };
  }

  if (typeof credential === 'string') {
    return verifyCompactToken(credential, options);
  }

  const preVerified = parsePreVerified(credential);
  if (preVerified) {
    return verifyParsedClaims(preVerified.claims, options);
  }

  if ('token' in credential && typeof credential.token === 'string') {
    return verifyCompactToken(credential.token, options);
  }
  if ('raw' in credential && typeof credential.raw === 'string') {
    return verifyCompactToken(credential.raw, options);
  }

  return verifySignedEnvelope(credential as SignedCredentialEnvelope, credential, options);
}

export const verifyCredential = verifyOfflineCredential;

export function decodeCredentialClaims(credential: Credential | null | undefined): CredentialClaims | null {
  if (!credential) {
    return null;
  }
  if (typeof credential === 'string') {
    const parts = credential.split('.');
    if (parts.length !== 3) {
      return null;
    }
    const claims = base64UrlToJson(parts[1]!);
    return claims ? (getNestedClaims(claims) as CredentialClaims) : null;
  }
  if ('token' in credential && typeof credential.token === 'string') {
    return decodeCredentialClaims(credential.token);
  }
  if ('raw' in credential && typeof credential.raw === 'string') {
    return decodeCredentialClaims(credential.raw);
  }
  const preVerified = parsePreVerified(credential);
  if (preVerified) {
    return getNestedClaims(preVerified.claims) as CredentialClaims;
  }
  const envelope = credential as SignedCredentialEnvelope;
  const parsed = parseEnvelopePayload(envelope.payload ?? envelope.claims ?? envelope.data ?? envelope.credential);
  return parsed ? (getNestedClaims(parsed.claims) as CredentialClaims) : null;
}

export function isCredentialExpired(
  credential: Credential | null | undefined,
  now: number | Date = Date.now(),
  clockSkewMs = 0,
): boolean {
  const claims = decodeCredentialClaims(credential);
  if (!claims) {
    return true;
  }
  const expiration = readExpiration(claims);
  return expiration === null || normalizeNow(now) + clockSkewMs >= expiration;
}

export function signCredential(
  claims: CredentialClaims,
  secret: string | Uint8Array,
  algorithm: 'HS256' | 'HS384' | 'HS512' = 'HS256',
): SignedCredentialEnvelope {
  if (algorithm !== 'HS256') {
    throw new Error(`${algorithm} is not supported by the built-in signer`);
  }
  const secretBytes = typeof secret === 'string' ? utf8Bytes(secret) : secret;
  const data = stableStringify(claims);
  const signature = bytesToBase64Url(hmac(sha256, secretBytes, utf8Bytes(data)));
  return {
    payload: claims,
    signature,
    algorithm,
  };
}

export function signJwt(
  claims: CredentialClaims,
  secret: string | Uint8Array,
  header: Record<string, unknown> = { alg: 'HS256', typ: 'JWT' },
): string {
  const secretBytes = typeof secret === 'string' ? utf8Bytes(secret) : secret;
  const encodedHeader = bytesToBase64Url(utf8Bytes(JSON.stringify(header)));
  const encodedClaims = bytesToBase64Url(utf8Bytes(JSON.stringify(claims)));
  const data = `${encodedHeader}.${encodedClaims}`;
  const signature = bytesToBase64Url(hmac(sha256, secretBytes, utf8Bytes(data)));
  return `${data}.${signature}`;
}

export function credentialAllowsPackage(
  verification: CredentialVerificationResult,
  packageNames: string | string[],
): boolean {
  if (!verification.valid) {
    return false;
  }
  const normalized = verification.packages.map((value) =>
    value.trim() === '*'
      ? '*'
      : value.toLowerCase().replace(/@react-native-vector-icons\//g, '').replace(/[^a-z0-9]/g, ''),
  );
  if (normalized.includes('*') || normalized.includes('pro') || normalized.includes('paid')) {
    return true;
  }

  const candidates = Array.isArray(packageNames) ? packageNames : [packageNames];
  return candidates.some((candidate) => {
    const normalizedCandidate = candidate
      .toLowerCase()
      .replace(/@react-native-vector-icons\//g, '')
      .replace(/[^a-z0-9]/g, '');
    return normalized.includes(normalizedCandidate);
  });
}

export function getCredentialExpiration(
  credential: Credential | null | undefined,
): number | null {
  const claims = decodeCredentialClaims(credential);
  return claims ? readExpiration(claims) : null;
}

export const credentialUtils = {
  base64ToBytes,
  bytesToBase64,
  bytesToBase64Url,
  bytesToHex,
  decodeJsonPart,
  hmac,
  sha256,
  stableStringify,
  utf8Bytes,
  utf8String,
};
