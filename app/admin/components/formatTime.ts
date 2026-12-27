import { formatDistanceToNow } from 'date-fns';

export function formatRelativeTime(isoValue: string | null | undefined): string {
  if (!isoValue) return 'Never';
  const parsed = new Date(isoValue);
  if (Number.isNaN(parsed.getTime())) return 'Unknown';
  return formatDistanceToNow(parsed, { addSuffix: true });
}
