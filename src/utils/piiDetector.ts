/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * PII Detection & Scrubbing Utility for NileFound
 * Prevents students from posting matric numbers, phone numbers, or email addresses
 * in public item titles or descriptions, and reuses the same regexes in telemetry scrubbing.
 */

// Matches Nigerian matriculation numbers (e.g. 23/0481, 24/ENG/0192, 2023/10293) and 9-digit student IDs (e.g. 201203045)
const MATRIC_REGEX = /\b(?:\d{2}|\d{4})\/(?:[A-Za-z]{2,5}\/)?\d{2,6}\b|\b\d{9}\b/i;
const MATRIC_REGEX_GLOBAL = new RegExp(MATRIC_REGEX.source, 'gi');

// Matches Nigerian phone numbers:
// - contiguous: 08031234567, +2348031234567, 2348031234567
// - grouped:    0803-123-4567, 080 3123 4567, 0803 123 45 67, +234 803 123 4567, +234 80 3123 4567
const NIGERIAN_PHONE_SOURCE =
  '(?:\\+?234|0)[789][01]\\d{8}\\b' +
  '|(?:\\+?234[\\s.-]?[789][01]|0[789][01])[\\s.-]?\\d[\\s.-]?\\d{3}[\\s.-]?\\d{2}[\\s.-]?\\d{2}\\b' +
  '|(?:\\+?234[\\s.-]?[789][01]\\d|0[789][01]\\d)[\\s.-]?\\d{3}[\\s.-]?\\d{4}\\b';
const NIGERIAN_PHONE_REGEX = new RegExp(NIGERIAN_PHONE_SOURCE);
const NIGERIAN_PHONE_REGEX_GLOBAL = new RegExp(NIGERIAN_PHONE_SOURCE, 'g');

// Matches standard email addresses
const EMAIL_REGEX = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/;
const EMAIL_REGEX_GLOBAL = new RegExp(EMAIL_REGEX.source, 'g');

export interface PiiCheckResult {
  hasPii: boolean;
  type?: 'matric' | 'phone' | 'email';
  matchedText?: string;
  errorMessage?: string;
}

/**
 * Checks a string for sensitive personal identifiable information (PII).
 * Returns whether PII was detected and a plain error message.
 */
export function detectPii(text: string): PiiCheckResult {
  if (!text) return { hasPii: false };

  // Check phone numbers first so 11-digit/13-digit numbers are categorized accurately
  const phoneMatch = text.match(NIGERIAN_PHONE_REGEX);
  if (phoneMatch) {
    return {
      hasPii: true,
      type: 'phone',
      matchedText: phoneMatch[0],
      errorMessage: 'Remove the phone number. Contact only happens after your claim is approved.',
    };
  }

  // Check for matric number (slash format or 9-digit student ID)
  const matricMatch = text.match(MATRIC_REGEX);
  if (matricMatch) {
    return {
      hasPii: true,
      type: 'matric',
      matchedText: matricMatch[0],
      errorMessage: 'Remove the matric number. Identity details must stay private.',
    };
  }

  // Check for email address
  const emailMatch = text.match(EMAIL_REGEX);
  if (emailMatch) {
    return {
      hasPii: true,
      type: 'email',
      matchedText: emailMatch[0],
      errorMessage: 'Remove the email address. Contact only happens after your claim is approved.',
    };
  }

  return { hasPii: false };
}

/** Redacts email addresses, Nigerian phone numbers, and matriculation numbers for logs/telemetry. */
export function scrubPiiText(text: string): string {
  if (!text) return text;
  return text
    .replace(EMAIL_REGEX_GLOBAL, '[redacted-email]')
    .replace(NIGERIAN_PHONE_REGEX_GLOBAL, '[redacted-phone]')
    .replace(MATRIC_REGEX_GLOBAL, '[redacted-matric]');
}
