import type { StemGraphConfig } from '../types/graph';

interface SharedPayload {
  v: 1;
  c: StemGraphConfig;
  w: { xMin: number; xMax: number; yMin: number; yMax: number };
  s: number;
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToBytes(b64u: string): Uint8Array {
  const b64 = b64u.replace(/-/g, '+').replace(/_/g, '/');
  const pad = b64.length % 4 === 0 ? '' : '='.repeat(4 - (b64.length % 4));
  const binary = atob(b64 + pad);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function encodeGraphShareUrl(
  config: StemGraphConfig,
  windowBounds: { xMin: number; xMax: number; yMin: number; yMax: number },
  sweepSpeed: number,
): string {
  const payload: SharedPayload = {
    v: 1,
    c: config,
    w: windowBounds,
    s: sweepSpeed,
  };
  const json = JSON.stringify(payload);
  const bytes = new TextEncoder().encode(json);
  const encoded = bytesToBase64Url(bytes);
  const url = new URL(window.location.href);
  url.searchParams.set('g', encoded);
  return url.toString();
}

export function decodeGraphShareParam(
  encoded: string | null,
): {
  config: StemGraphConfig;
  windowBounds: { xMin: number; xMax: number; yMin: number; yMax: number };
  sweepSpeed: number;
} | null {
  if (!encoded) return null;
  try {
    const bytes = base64UrlToBytes(encoded);
    const json = new TextDecoder().decode(bytes);
    const parsed = JSON.parse(json) as Partial<SharedPayload>;
    if (
      parsed?.v !== 1 ||
      !parsed.c ||
      typeof parsed.c.title !== 'string' ||
      typeof parsed.c.kind !== 'string' ||
      !parsed.c.defaultWindow
    ) {
      return null;
    }
    const win = parsed.w ?? parsed.c.defaultWindow;
    const speed =
      typeof parsed.s === 'number' && Number.isFinite(parsed.s) && parsed.s >= 0.25 && parsed.s <= 3
        ? parsed.s
        : 0.75;
    return {
      config: parsed.c,
      windowBounds: win,
      sweepSpeed: speed,
    };
  } catch {
    return null;
  }
}
