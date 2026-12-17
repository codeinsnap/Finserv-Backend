import type { NextFunction, Request, Response } from 'express';

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function sanitizeValue(value: unknown, skipTrim = false): unknown {
  if (typeof value === 'string') {
    const noNullBytes = value.replaceAll('\0', '');
    return skipTrim ? noNullBytes : noNullBytes.trim();
  }
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeValue(item, skipTrim));
  }
  if (value !== null && typeof value === 'object') {
    const cleanObj: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
      if (FORBIDDEN_KEYS.has(key)) continue;
      // Preserve exact whitespace in password fields
      cleanObj[key] = sanitizeValue(val, key.toLowerCase().includes('password'));
    }
    return cleanObj;
  }
  return value;
}

export function sanitizeInput(req: Request, _res: Response, next: NextFunction): void {
  if (req.body && typeof req.body === 'object') {
    req.body = sanitizeValue(req.body);
  }
  next();
}
