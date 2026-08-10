import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import {
  ALLOWED_EXTENSION_ORIGINS,
  STORE_EXTENSION_ID,
  UNPACKED_EXTENSION_ID,
} from '../src/services/extension-identity';

type Manifest = { readonly key?: unknown };

function deriveExtensionId(publicKey: string): string {
  const digest = createHash('sha256').update(Buffer.from(publicKey, 'base64')).digest().subarray(0, 16);
  return [...digest]
    .map((byte) => String.fromCharCode(97 + Math.floor(byte / 16), 97 + (byte % 16)))
    .join('');
}

const manifestUrl = new URL('../../chrome-extension/src/manifest.json', import.meta.url);
const manifest: Manifest = JSON.parse(readFileSync(manifestUrl, 'utf8'));
if (typeof manifest.key !== 'string') throw new TypeError('manifest key must be a public SPKI string');

const derivedId = deriveExtensionId(manifest.key);
if (derivedId !== UNPACKED_EXTENSION_ID) {
  throw new Error(`unpacked extension ID mismatch: ${derivedId}`);
}

const expectedOrigins = new Set([
  `chrome-extension://${STORE_EXTENSION_ID}`,
  `chrome-extension://${derivedId}`,
]);
if (ALLOWED_EXTENSION_ORIGINS.size !== expectedOrigins.size
  || [...expectedOrigins].some((origin) => !ALLOWED_EXTENSION_ORIGINS.has(origin))) {
  throw new Error('allowed extension origins do not match committed identities');
}

process.stdout.write(`${derivedId}\n`);
