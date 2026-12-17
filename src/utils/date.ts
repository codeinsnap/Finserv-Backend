export function parseDateOnly(dateStr: string): Date {
  // Parse YYYY-MM-DD or ISO string into UTC midnight Date for @db.Date columns
  const ymd = dateStr.slice(0, 10);
  const [yearStr, monthStr, dayStr] = ymd.split('-');
  const year = Number(yearStr);
  const month = Number(monthStr);
  const day = Number(dayStr);
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) {
    const parsed = new Date(dateStr);
    if (Number.isNaN(parsed.getTime())) {
      throw new Error(`Invalid date string: ${dateStr}`);
    }
    return new Date(Date.UTC(parsed.getUTCFullYear(), parsed.getUTCMonth(), parsed.getUTCDate()));
  }
  return new Date(Date.UTC(year, month - 1, day));
}

export function formatDateOnly(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function getIstNowParts(referenceDate: Date = new Date()): {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  ymd: string;
  dateOnly: Date;
} {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });

  const parts = formatter.formatToParts(referenceDate);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);

  const year = get('year');
  const month = get('month');
  const day = get('day');
  const hour = get('hour') === 24 ? 0 : get('hour');
  const minute = get('minute');
  const ymd = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;

  return {
    year,
    month,
    day,
    hour,
    minute,
    ymd,
    dateOnly: new Date(Date.UTC(year, month - 1, day)),
  };
}

export function formatJoinedMonthYear(date: Date): string {
  return new Intl.DateTimeFormat('en-US', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(date);
}

export function formatMonthKeyLabel(monthKey: string): string {
  const [yearStr, monthStr] = monthKey.split('-');
  const year = Number(yearStr);
  const month = Number(monthStr);
  if (!Number.isFinite(year) || !Number.isFinite(month) || month < 1 || month > 12) {
    return monthKey;
  }
  return new Intl.DateTimeFormat('en-US', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(year, month - 1, 1)));
}

export function addFrequencyToDate(
  date: Date,
  frequency: 'weekly' | 'monthly' | 'quarterly' | 'yearly',
): Date {
  const year = date.getUTCFullYear();
  const month = date.getUTCMonth();
  const day = date.getUTCDate();

  if (frequency === 'weekly') {
    return new Date(Date.UTC(year, month, day + 7));
  }

  const monthsToAdd = frequency === 'monthly' ? 1 : frequency === 'quarterly' ? 3 : 12;
  const targetMonthIndex = month + monthsToAdd;
  const targetYear = year + Math.floor(targetMonthIndex / 12);
  const normalizedMonth = ((targetMonthIndex % 12) + 12) % 12;
  const daysInTargetMonth = new Date(Date.UTC(targetYear, normalizedMonth + 1, 0)).getUTCDate();
  const clampedDay = Math.min(day, daysInTargetMonth);

  return new Date(Date.UTC(targetYear, normalizedMonth, clampedDay));
}

export function computeInitialNextRunDate(
  startDate: Date,
  frequency: 'one-time' | 'weekly' | 'monthly' | 'quarterly' | 'yearly',
  todayIstDateOnly: Date = getIstNowParts().dateOnly,
): Date | null {
  if (frequency === 'one-time') return null;
  let next = addFrequencyToDate(startDate, frequency);
  // If startDate was in the past, step forward until next > startDate (and if still before today, keep first unrun or next future? Wait: for newly created historical recurring entry, stepping until > today prevents sudden backfill unless desired; wait - let's step until >= today if startDate < today!)
  while (next < todayIstDateOnly) {
    next = addFrequencyToDate(next, frequency);
  }
  return next;
}

export function computeMonthlyDayDate(year: number, month1To12: number, dayOfMonth: number): Date {
  const clampedDay = Math.max(1, Math.min(28, dayOfMonth));
  return new Date(Date.UTC(year, month1To12 - 1, clampedDay));
}
