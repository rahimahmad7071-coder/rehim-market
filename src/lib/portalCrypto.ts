export interface PortalLinkParams {
  marketId: string;
  secretCode: string;
}

export function parsePortalParamsFromSearch(search: string): PortalLinkParams {
  const params = new URLSearchParams(search);
  return {
    marketId: (params.get('market') || '').trim(),
    secretCode: (params.get('code') || '').trim(),
  };
}

export function parsePortalLinkInput(rawInput: string): PortalLinkParams | null {
  const trimmed = rawInput.trim();
  if (!trimmed) return null;

  try {
    const url = trimmed.startsWith('http://') || trimmed.startsWith('https://')
      ? new URL(trimmed)
      : new URL(trimmed.startsWith('?') ? `https://portal.local/${trimmed}` : `https://portal.local/?${trimmed}`);
    const marketId = (url.searchParams.get('market') || '').trim();
    const secretCode = (url.searchParams.get('code') || '').trim();
    if (marketId && secretCode) {
      return { marketId, secretCode };
    }
  } catch {
    // Fallback regex extraction if user pasted partial text containing query params
    const marketMatch = /[?&]market=([^&\s]+)/i.exec(trimmed);
    const codeMatch = /[?&]code=([^&\s]+)/i.exec(trimmed);
    if (marketMatch && codeMatch) {
      return {
        marketId: decodeURIComponent(marketMatch[1]).trim(),
        secretCode: decodeURIComponent(codeMatch[1]).trim(),
      };
    }
  }
  return null;
}

/**
 * Normalizes any Indian/international phone entry to its last 10 digits.
 * Returns empty string if fewer than 10 digits are present.
 */
export function normalizePhone10(rawPhone: string): string {
  const digits = rawPhone.replace(/\D/g, '');
  if (digits.length < 10) return '';
  return digits.slice(-10);
}

/**
 * Computes lowercase hex SHA-256 of `${marketId}:${secretCode}:${phone10}`.
 */
export async function computePortalId(
  marketId: string,
  secretCode: string,
  phone10: string
): Promise<string> {
  const payload = `${marketId}:${secretCode}:${phone10}`;
  const encoded = new TextEncoder().encode(payload);
  const hashBuffer = await window.crypto.subtle.digest('SHA-256', encoded);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
}
