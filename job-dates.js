const DAY_MS = 86_400_000;

export function localToday(date = new Date()) {
  if (!Number.isFinite(date.getTime())) return '';
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

export function validDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return '';
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) && new Date(timestamp).toISOString().slice(0, 10) === value ? value : '';
}

export function addDays(value, days) {
  if (!validDate(value) || !Number.isInteger(days)) return '';
  const shifted = new Date(Date.parse(value) + days * DAY_MS);
  if (!Number.isFinite(+shifted)) return '';
  return validDate(shifted.toISOString().split('T')[0]);
}

export function dayDiff(from, to = localToday()) {
  if (!validDate(from) || !validDate(to)) return null;
  return (Date.parse(to) - Date.parse(from)) / DAY_MS;
}
