import type { LangCode } from './i18n';

const LOCALE_TAGS: Record<LangCode, string> = {
  en: 'en-US',
  ru: 'ru-RU',
  es: 'es-ES',
  hi: 'hi-IN',
  id: 'id-ID',
  'pt-BR': 'pt-BR',
  fr: 'fr-FR',
  vi: 'vi-VN',
  de: 'de-DE',
  uk: 'uk-UA',
  tr: 'tr-TR',
  bn: 'bn-BD',
};

export function getLocaleTag(lang?: LangCode): string {
  return lang ? LOCALE_TAGS[lang] : 'en-US';
}

export function formatBalance(amount: number): string {
  return Number.isFinite(amount) ? amount.toFixed(6) : '0.000000';
}

export function formatMiningRate(rate: number): string {
  return rate.toFixed(6);
}

export function formatNumber(amount: number): string {
  if (amount >= 1000000) return (amount / 1000000).toFixed(2) + 'M';
  if (amount >= 1000) return (amount / 1000).toFixed(2) + 'K';
  return amount.toFixed(0);
}

export function getAppDateKey(date = new Date()): string {
  return date.toISOString().slice(0, 10);
}

export function isSameUtcDay(value: string | null | undefined, now = new Date()): boolean {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (!trimmed) return false;

  const dateKeyMatch = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (dateKeyMatch) {
    const year = Number(dateKeyMatch[1]);
    const month = Number(dateKeyMatch[2]);
    const day = Number(dateKeyMatch[3]);
    const parsed = new Date(Date.UTC(year, month - 1, day));
    if (
      parsed.getUTCFullYear() !== year
      || parsed.getUTCMonth() !== month - 1
      || parsed.getUTCDate() !== day
    ) {
      return false;
    }
    return (
      year === now.getUTCFullYear()
      && month - 1 === now.getUTCMonth()
      && day === now.getUTCDate()
    );
  }

  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) return false;
  return (
    parsed.getUTCFullYear() === now.getUTCFullYear()
    && parsed.getUTCMonth() === now.getUTCMonth()
    && parsed.getUTCDate() === now.getUTCDate()
  );
}

export function formatDate(date: string, lang?: LangCode): string {
  const d = new Date(date);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString(getLocaleTag(lang), { month: 'short', day: 'numeric' });
}

export function formatTime(date: string, lang?: LangCode): string {
  const d = new Date(date);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleTimeString(getLocaleTag(lang), { hour: '2-digit', minute: '2-digit' });
}

export function formatDateTime(date: string, lang?: LangCode): string {
  return `${formatDate(date, lang)} ${formatTime(date, lang)}`;
}

const BONUS_SPIN_UTC_ALIASES = new Set([
  'utc',
  'etc/utc',
  'gmt',
  'etc/gmt',
  'etc/gmt+0',
  'etc/gmt-0',
  'gmt+0',
  'gmt-0',
  'uct',
  'etc/uct',
  'greenwich',
  'universal',
  'zulu',
]);

const BONUS_SPIN_FRACTIONAL_OFFSET_ZONES: Record<number, string> = {
  [-570]: 'Pacific/Marquesas',
  [-210]: 'America/St_Johns',
  [-150]: 'America/St_Johns',
  [210]: 'Asia/Tehran',
  [270]: 'Asia/Kabul',
  [330]: 'Asia/Kolkata',
  [345]: 'Asia/Kathmandu',
  [390]: 'Asia/Yangon',
  [525]: 'Australia/Eucla',
  [570]: 'Australia/Darwin',
  [630]: 'Australia/Lord_Howe',
  [765]: 'Pacific/Chatham',
  [825]: 'Pacific/Chatham',
};

function isBonusSpinUtcAlias(value: unknown): boolean {
  if (typeof value !== 'string') return false;
  return BONUS_SPIN_UTC_ALIASES.has(value.trim().toLowerCase());
}

function resolveBonusSpinZoneFromOffsetMinutes(offsetMinutes: number): string | null {
  if (!Number.isFinite(offsetMinutes)) return null;
  const rounded = Math.round(offsetMinutes);
  if (rounded < -720 || rounded > 840) return null;
  if (rounded === 0) return 'UTC';
  if (rounded % 60 === 0) {
    const hours = rounded / 60;
    const candidate = hours > 0 ? `Etc/GMT-${hours}` : `Etc/GMT+${Math.abs(hours)}`;
    return isValidIanaTimeZone(candidate) ? candidate : null;
  }
  const mapped = BONUS_SPIN_FRACTIONAL_OFFSET_ZONES[rounded];
  return mapped && isValidIanaTimeZone(mapped) ? mapped : null;
}

function normalizeBonusSpinTimeZone(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 100) return null;
  const offsetMatch = trimmed.match(/^(?:UTC|GMT)?\s*([+-])\s*(\d{1,2})(?::?(\d{2}))?$/i);
  if (offsetMatch) {
    const sign = offsetMatch[1] === '-' ? -1 : 1;
    const hours = Number(offsetMatch[2]);
    const minutes = Number(offsetMatch[3] ?? '0');
    if (hours <= 14 && minutes < 60) {
      return resolveBonusSpinZoneFromOffsetMinutes(sign * (hours * 60 + minutes));
    }
  }
  return isValidIanaTimeZone(trimmed) ? trimmed : null;
}

export function isValidIanaTimeZone(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 100) return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: trimmed });
    return true;
  } catch {
    return false;
  }
}

export function getClientTimeZone(): string | null {
  let offsetMinutes: number | null = null;
  try {
    const rawOffset = new Date().getTimezoneOffset();
    if (Number.isFinite(rawOffset)) {
      offsetMinutes = -rawOffset;
    }
  } catch {
    offsetMinutes = null;
  }

  try {
    const rawTz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const normalized = normalizeBonusSpinTimeZone(rawTz);
    if (normalized) {
      if (isBonusSpinUtcAlias(normalized) && offsetMinutes !== null && offsetMinutes !== 0) {
        return resolveBonusSpinZoneFromOffsetMinutes(offsetMinutes) ?? normalized;
      }
      return normalized;
    }
  } catch {
    // Fall back to numeric timezone offset below.
  }

  return offsetMinutes !== null ? resolveBonusSpinZoneFromOffsetMinutes(offsetMinutes) : null;
}

export function parseBonusSpinDeadline(value: string | Date | null | undefined): Date | null {
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value;
  }
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return null;

  const sqlUtcMatch = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})[\sT](\d{2}):(\d{2})(?::(\d{2}))?\s*UTC$/i);
  if (sqlUtcMatch) {
    const year = Number(sqlUtcMatch[1]);
    const month = Number(sqlUtcMatch[2]);
    const day = Number(sqlUtcMatch[3]);
    const hour = Number(sqlUtcMatch[4]);
    const minute = Number(sqlUtcMatch[5]);
    const second = Number(sqlUtcMatch[6] ?? '0');
    const ms = Date.UTC(year, month - 1, day, hour, minute, second);
    const parsed = new Date(ms);
    if (
      parsed.getUTCFullYear() === year
      && parsed.getUTCMonth() === month - 1
      && parsed.getUTCDate() === day
      && parsed.getUTCHours() === hour
      && parsed.getUTCMinutes() === minute
      && parsed.getUTCSeconds() === second
    ) {
      return parsed;
    }
    return null;
  }

  const dmyUtcMatch = trimmed.match(/^(\d{1,2})\s+([A-Za-z]{3})\s+(\d{4}),\s*(\d{2}):(\d{2})\s*UTC$/i);
  if (dmyUtcMatch) {
    const candidate = new Date(`${dmyUtcMatch[2]} ${dmyUtcMatch[1]}, ${dmyUtcMatch[3]} ${dmyUtcMatch[4]}:${dmyUtcMatch[5]}:00 UTC`);
    return Number.isNaN(candidate.getTime()) ? null : candidate;
  }

  let normalizedIso = /^\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2}/.test(trimmed)
    ? trimmed.replace(/\s+/, 'T')
    : trimmed;
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?[+-]\d{2}$/.test(normalizedIso)) {
    normalizedIso = `${normalizedIso}:00`;
  }
  const parsed = new Date(normalizedIso);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

export function formatBonusSpinLocalDeadline(
  value: string | Date | null | undefined,
  timeZone?: string | null,
): string {
  const date = parseBonusSpinDeadline(value);
  if (!date) return '';
  const resolvedZone = normalizeBonusSpinTimeZone(timeZone) ?? (getClientTimeZone() ?? 'UTC');
  const parts = new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
    hourCycle: 'h12',
    timeZone: resolvedZone,
  }).formatToParts(date);
  const partMap = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  const month = partMap.month ?? '';
  const day = partMap.day ?? '';
  const year = partMap.year ?? '';
  const hour = (partMap.hour ?? '12').padStart(2, '0');
  const minute = (partMap.minute ?? '00').padStart(2, '0');
  const dayPeriod = (partMap.dayPeriod ?? '').toUpperCase();
  if (!month || !day || !year || !dayPeriod) {
    return new Intl.DateTimeFormat('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
      timeZone: resolvedZone,
    }).format(date).replace(/\u202f/g, ' ');
  }
  return `${month} ${day}, ${year}, ${hour}:${minute} ${dayPeriod}`;
}

export function timeUntilTomorrow(): string {
  const now = new Date();
  const nextUtcMidnight = Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate() + 1,
    0,
    0,
    0,
    0,
  );
  const diff = Math.max(nextUtcMidnight - now.getTime(), 0);
  const hours = Math.floor(diff / (1000 * 60 * 60));
  const minutes = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));
  return `${hours}h ${minutes}m`;
}

const BOUNCEABLE_TAG = 0x11;
const NON_BOUNCEABLE_TAG = 0x51;

function hexToBytes(hex: string): Uint8Array {
  const cleanHex = hex.startsWith('0x') ? hex.slice(2) : hex;
  const bytes = new Uint8Array(cleanHex.length / 2);
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = parseInt(cleanHex.substr(i * 2, 2), 16);
  }
  return bytes;
}

function crc16(data: Uint8Array): number {
  let crc = 0;
  for (let i = 0; i < data.length; i++) {
    crc ^= data[i] << 8;
    for (let j = 0; j < 8; j++) {
      crc = (crc & 0x8000) !== 0 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
    }
  }
  return crc & 0xffff;
}

function bytesToBase64Url(data: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < data.length; i++) {
    binary += String.fromCharCode(data[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToBytes(value: string): Uint8Array | null {
  try {
    const normalized = value.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - value.length % 4) % 4);
    const binary = atob(normalized);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return bytes;
  } catch {
    return null;
  }
}

export function isValidTonAddress(address: string): boolean {
  const value = address.trim();
  if (/^-?\d:[0-9a-fA-F]{64}$/.test(value)) {
    const workchain = Number(value.split(':')[0]);
    return workchain === 0 || workchain === -1;
  }

  if (!/^[A-Za-z0-9_-]{48}$/.test(value)) return false;
  const bytes = base64UrlToBytes(value);
  if (!bytes || bytes.length !== 36) return false;
  if ((bytes[0] & 0x3f) !== BOUNCEABLE_TAG && (bytes[0] & 0x3f) !== NON_BOUNCEABLE_TAG) return false;

  const payload = bytes.slice(0, 34);
  const expectedCrc = (bytes[34] << 8) | bytes[35];
  return crc16(payload) === expectedCrc;
}

export function toUserFriendlyAddress(rawAddress: string, bounceable = true): string {
  if (!rawAddress) return rawAddress;

  let workchain: number;
  let keyBytes: Uint8Array;
  if (/^[A-Za-z0-9\-_]{48}$/.test(rawAddress)) {
    const bytes = base64UrlToBytes(rawAddress);
    if (!bytes || bytes.length !== 36 || (bytes[0] & 0x3f) !== BOUNCEABLE_TAG && (bytes[0] & 0x3f) !== NON_BOUNCEABLE_TAG) return rawAddress;
    const payload = bytes.slice(0, 34);
    const expectedCrc = (bytes[34] << 8) | bytes[35];
    if (crc16(payload) !== expectedCrc) return rawAddress;
    workchain = payload[1] === 0xff ? -1 : payload[1];
    keyBytes = payload.slice(2);
  } else {
    const parts = rawAddress.split(':');
    if (parts.length !== 2) return rawAddress;
    workchain = parseInt(parts[0], 10);
    keyBytes = hexToBytes(parts[1]);
  }

  if (!Number.isInteger(workchain) || (workchain !== 0 && workchain !== -1) || keyBytes.length !== 32) return rawAddress;

  const preimage = new Uint8Array(34);
  preimage[0] = bounceable ? BOUNCEABLE_TAG : NON_BOUNCEABLE_TAG;
  preimage[1] = workchain < 0 ? 0xff : workchain & 0xff;
  preimage.set(keyBytes, 2);

  const crc = crc16(preimage);
  const fullData = new Uint8Array(36);
  fullData.set(preimage, 0);
  fullData[34] = (crc >> 8) & 0xff;
  fullData[35] = crc & 0xff;

  return bytesToBase64Url(fullData);
}
