export const ALLOWED_ADMIN_ROLES = new Set(['admin', 'superadmin']);

export function isAdminRole(role: string | null | undefined): boolean {
  return typeof role === 'string' && ALLOWED_ADMIN_ROLES.has(role);
}
