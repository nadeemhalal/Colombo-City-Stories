// Numbers that do something special when dialled on Midan's phone. Only slow one-way hashes are kept here,
// because this code is public: the numbers themselves are not written down anywhere in the project.

export type Secret = 'repair' | 'money';
const HASHES: Record<string, Secret> = {
  '3c3924a5ed5597f3c03e0ee1ebd139b3': 'repair',
  '002a1ea9a67e9863ab6da7145d30933f': 'money',
};

/** what a dialled number unlocks, or null for an ordinary number */
export async function secretFor(digits: string): Promise<Secret | null> {
  // browsers only offer this on https and localhost
  if (digits.length !== 10 || !globalThis.crypto?.subtle) return null;
  const text = new TextEncoder(), key = await crypto.subtle.importKey('raw', text.encode(digits), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: text.encode('ccs-dial'), iterations: 400000 }, key, 128);
  return HASHES[[...new Uint8Array(bits)].map((b) => b.toString(16).padStart(2, '0')).join('')] ?? null;
}
