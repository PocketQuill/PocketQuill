// Agreement hashes are independent of asset inventories and build versions.
export const normalizedText = text => text.replace(/\r\n?/g, '\n');
export async function agreementHash(text) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(normalizedText(text)));
  return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2,'0')).join('');
}
// Verified agreement shipped by the previous version-only receipt workflow.
const legacy = {"1.0":"070e9991b70786806c519026d9cc5a9d4a1043a8e08ea7583d86a37a669c9eaa"};
export function receiptKey(appId, version, digest) { return appId + ':terms:' + version + ':' + digest; }
export function hasAgreement(storage, appId, version, digest) {
  const key = receiptKey(appId, version, digest);
  try {
    if (storage.getItem(key) === 'agreed') return true;
    if (legacy[version] === digest && storage.getItem(appId + ':terms:' + version) === 'agreed') {
      storage.setItem(key, 'agreed');
      return true;
    }
  } catch {}
  return false;
}
