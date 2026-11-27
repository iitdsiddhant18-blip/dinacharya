export function generateId(): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  // Runtime fallback for React Native environments without globalThis.crypto.randomUUID
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const expoCrypto = require('expo-crypto') as { randomUUID: () => string };
  return expoCrypto.randomUUID();
}
