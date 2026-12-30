/**
 * Typed access to WebCrypto and TextEncoder present in Convex's V8 runtime and Node/Vitest,
 * without pulling DOM lib globals into React Native's tsconfig.
 */
interface SubtleLike {
  digest(algorithm: string, data: ArrayBuffer | Uint8Array): Promise<ArrayBuffer>;
  importKey(
    format: "raw",
    keyData: ArrayBuffer | Uint8Array,
    algorithm: { name: string; hash: string },
    extractable: boolean,
    keyUsages: string[],
  ): Promise<unknown>;
  sign(algorithm: string, key: unknown, data: ArrayBuffer | Uint8Array): Promise<ArrayBuffer>;
}

interface WebCryptoLike {
  subtle: SubtleLike;
  getRandomValues<T extends ArrayBufferView>(array: T): T;
  randomUUID(): string;
}

interface TextEncoderLike {
  encode(input: string): Uint8Array;
}

export function getWebCrypto(): WebCryptoLike {
  return (globalThis as unknown as { crypto: WebCryptoLike }).crypto;
}

export function encodeUtf8(input: string): Uint8Array {
  const Ctor = (globalThis as unknown as { TextEncoder: new () => TextEncoderLike }).TextEncoder;
  return new Ctor().encode(input);
}
