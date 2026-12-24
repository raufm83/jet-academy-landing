import { Role } from '@prisma/client';

export const POST_EDITORS = [Role.ADMIN, Role.AUTHOR, Role.CONTENTMANAGER];
export const GLOSSARY_EDITORS = [Role.ADMIN, Role.STAFF, Role.CONTENTMANAGER, Role.AUTHOR];
export const COURSE_EDITORS = [Role.ADMIN, Role.STAFF, Role.CONTENTMANAGER];

export function mayReadDrafts(value: unknown, role: Role | undefined, allowed: readonly Role[]) {
  return (value === true || value === 'true') && !!role && allowed.includes(role);
}
