import { assertState } from './model.js';

const KDF = { name: 'PBKDF2', hash: 'SHA-256', iterations: 600000 };
const FORMAT = 'ledger-local-vault';
const CIPHER = 'AES-GCM';
const DB_NAME = 'ledger-local-vault-v1';
const STORE = 'vault';
const SLOT = 'primary';
const text = new TextEncoder();
const decoder = new TextDecoder('utf-8', { fatal: true });
export const maxBackupBytes = 96 * 1024 * 1024;
const random = size => crypto.getRandomValues(new Uint8Array(size));

function encode(bytes) {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(binary);
}
function decode(value) {
  return Uint8Array.from(atob(value), letter => letter.charCodeAt(0));
}
function metadata(salt) {
  return { format: FORMAT, version: 1, kdf: { ...KDF, salt }, cipher: CIPHER };
}
function aad(envelope) {
  return text.encode(JSON.stringify(metadata(envelope.kdf.salt)));
}
export function validateEnvelope(value) {
  const bad = () => Error('This is not a supported PocketQuill encrypted backup.');
  if (value?.format !== FORMAT || value.version !== 1 || value.cipher !== CIPHER
    || value.kdf?.name !== KDF.name || value.kdf.hash !== KDF.hash || value.kdf.iterations !== KDF.iterations) throw bad();
  if (typeof value.kdf.salt !== 'string' || !/^[A-Za-z0-9+/]{22}==$/.test(value.kdf.salt)
    || typeof value.iv !== 'string' || !/^[A-Za-z0-9+/]{16}$/.test(value.iv)
    || typeof value.ciphertext !== 'string' || value.ciphertext.length < 24 || value.ciphertext.length > maxBackupBytes) throw bad();
  return { ...metadata(value.kdf.salt), iv: value.iv, ciphertext: value.ciphertext };
}
async function derive(password, salt) {
  const input = text.encode(password);
  try {
    const baseKey = await crypto.subtle.importKey('raw', input, 'PBKDF2', false, ['deriveKey']);
    return await crypto.subtle.deriveKey({ ...KDF, salt: decode(salt) }, baseKey, { name: CIPHER, length: 256 }, false, ['encrypt', 'decrypt']);
  } finally { input.fill(0); }
}
export async function encrypt(state, key, salt) {
  assertState(state);
  const iv = random(12);
  const envelope = { ...metadata(salt), iv: encode(iv) };
  const plaintext = text.encode(JSON.stringify(state));
  try {
    if (Math.ceil((plaintext.length + 16) / 3) * 4 + 512 > maxBackupBytes) throw Error('The vault is too large for this version.');
    const encrypted = await crypto.subtle.encrypt({ name: CIPHER, iv, additionalData: aad(envelope), tagLength: 128 }, key, plaintext);
    return { ...envelope, ciphertext: encode(new Uint8Array(encrypted)) };
  } finally { plaintext.fill(0); }
}
export async function createVault(state, password) {
  if ([...password].length < 12) throw Error('Use at least 12 characters.');
  const salt = encode(random(16));
  const key = await derive(password, salt);
  return { key, envelope: await encrypt(state, key, salt) };
}
export async function openVault(input, password) {
  const envelope = validateEnvelope(input);
  const key = await derive(password, envelope.kdf.salt);
  let plaintext;
  try {
    plaintext = new Uint8Array(await crypto.subtle.decrypt({
      name: CIPHER, iv: decode(envelope.iv), additionalData: aad(envelope), tagLength: 128,
    }, key, decode(envelope.ciphertext)));
  } catch { throw Error('The password is incorrect or the encrypted vault is damaged.'); }
  try { return { key, state: assertState(JSON.parse(decoder.decode(plaintext))), envelope }; }
  finally { plaintext.fill(0); }
}
export function parseBackup(raw) {
  try { return validateEnvelope(JSON.parse(raw)); }
  catch { throw Error('Choose a valid PocketQuill encrypted backup file.'); }
}
function openDB() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => {
      request.result.onversionchange = () => request.result.close();
      resolve(request.result);
    };
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(Error('Close other PocketQuill tabs, then reload.'));
  });
}
export async function readVault() {
  const db = await openDB();
  try {
    return await new Promise((resolve, reject) => {
      const transaction = db.transaction(STORE, 'readonly');
      const request = transaction.objectStore(STORE).get(SLOT);
      transaction.oncomplete = () => resolve(request.result ?? null);
      transaction.onabort = () => reject(transaction.error);
    });
  } finally { db.close(); }
}
export async function writeVault(envelope, expectedIv) {
  const db = await openDB();
  try {
    return await new Promise((resolve, reject) => {
      const transaction = db.transaction(STORE, 'readwrite');
      const store = transaction.objectStore(STORE);
      const current = store.get(SLOT);
      let conflict = false;
      current.onsuccess = () => {
        if ((current.result?.iv ?? null) !== expectedIv) {
          conflict = true;
          transaction.abort();
        } else {
          store.put(envelope, SLOT);
        }
      };
      transaction.oncomplete = () => resolve();
      transaction.onabort = () => reject(conflict
        ? Error('The vault changed in another tab. Lock, unlock, then retry with the latest records.')
        : transaction.error ?? Error('The vault write was interrupted.'));
    });
  } finally { db.close(); }
}
