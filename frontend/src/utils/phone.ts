const SCIENTIFIC_NOTATION_RE = /^[+-]?\d+(?:[.,]\d+)?[eE][+-]?\d+$/;
const TRAILING_DECIMAL_ZEROS_RE = /[.,]0+$/;
const AR_AREA_15_RE = /^(11|2\d{2,3}|3\d{2,3})15(\d{6,8})$/;

/**
 * Strips scientific notation, trailing decimal zeros (".0", ".00"),
 * whitespace and non-digit separators, preserving an explicit leading "+".
 */
export function sanitizePhone(raw: unknown): string | null {
  if (raw === null || raw === undefined) return null;

  let str: string;
  if (typeof raw === "number") {
    if (!Number.isFinite(raw)) return null;
    if (Number.isInteger(raw)) {
      str = BigInt(raw).toString();
    } else {
      str = Math.round(raw).toString();
    }
  } else if (typeof raw === "string") {
    str = raw.trim();
  } else {
    str = String(raw).trim();
  }

  if (!str) return null;

  if (SCIENTIFIC_NOTATION_RE.test(str)) {
    const parsed = Number(str.replace(",", "."));
    if (!Number.isFinite(parsed)) return null;
    str = Math.round(parsed).toString();
  }

  str = str.replace(TRAILING_DECIMAL_ZEROS_RE, "");

  const hasExplicitPlus = str.trimStart().startsWith("+");
  const digits = str.replace(/\D/g, "");
  if (!digits) return null;

  return hasExplicitPlus ? `+${digits}` : digits;
}

function normalizeArgentinaDigits(rawDigits: string): string {
  let digits = rawDigits;

  if (digits.startsWith("54")) {
    let rest = digits.slice(2);
    if (rest.startsWith("0")) {
      rest = rest.slice(1);
    }
    const hadNine = rest.startsWith("9");
    if (hadNine) {
      rest = rest.slice(1);
    }
    if (rest.length === 12) {
      const m = AR_AREA_15_RE.exec(rest);
      if (m && `${m[1]}${m[2]}`.length === 10) {
        rest = `${m[1]}${m[2]}`;
      }
    }
    if (rest.length === 10) {
      return `549${rest}`;
    }
    return hadNine ? `549${rest}` : `54${rest}`;
  }

  if (digits.startsWith("0")) {
    digits = digits.slice(1);
  }

  if (digits.length >= 11 && digits.length <= 13) {
    const m = AR_AREA_15_RE.exec(digits);
    if (m && `${m[1]}${m[2]}`.length === 10) {
      digits = `${m[1]}${m[2]}`;
    }
  }

  if (digits.length === 10) {
    return `549${digits}`;
  }

  return digits;
}

/**
 * Generates a canonical https://wa.me/<digits> URL.
 * - Preserves explicit international prefixes other than Argentina (+55, +1, +34, etc.).
 * - Treats numbers starting with 351 (or any Argentine area code) WITHOUT explicit "+" as Argentina (never Portugal +351).
 */
export function formatWhatsAppUrl(
  raw: unknown,
  message?: string
): string | null {
  const cleaned = sanitizePhone(raw);
  if (!cleaned) return null;

  let finalDigits: string;

  if (cleaned.startsWith("+")) {
    const digits = cleaned.slice(1);
    if (!digits) return null;
    if (digits.startsWith("54")) {
      finalDigits = normalizeArgentinaDigits(digits);
    } else {
      finalDigits = digits;
    }
  } else if (cleaned.startsWith("00") && cleaned.length >= 12) {
    const after00 = cleaned.slice(2);
    if (after00.startsWith("54")) {
      finalDigits = normalizeArgentinaDigits(after00);
    } else {
      finalDigits = after00;
    }
  } else {
    finalDigits = normalizeArgentinaDigits(cleaned);
  }

  if (!finalDigits) return null;

  const base = `https://wa.me/${finalDigits}`;
  if (message && message.length > 0) {
    return `${base}?text=${encodeURIComponent(message)}`;
  }
  return base;
}
