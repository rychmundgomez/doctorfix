// Usage: node scripts/hash-password.mjs "your password"
// Prints the value to store in the ADMIN_PASSWORD_HASH Cloudflare secret.
import { webcrypto as crypto } from 'node:crypto';
const pw = process.argv[2];
if (!pw || pw.length < 8) { console.error('Usage: node scripts/hash-password.mjs "a password of 8+ characters"'); process.exit(1); }
const b64 = (b) => Buffer.from(b).toString('base64');
const salt = crypto.getRandomValues(new Uint8Array(16));
const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveBits']);
const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 100000 }, key, 256);
console.log(`pbkdf2$100000$${b64(salt)}$${b64(new Uint8Array(bits))}`);
