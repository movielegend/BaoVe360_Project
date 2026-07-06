import { RoleScopeType } from '@prisma/client';
import { AuthenticatedUser } from '../interfaces/authenticated-user.interface';

export function isAdmin(user: AuthenticatedUser): boolean {
  return user.roles.some((role) => role.code === 'ADMIN');
}

export function canAccessDepartment(user: AuthenticatedUser, departmentId: string): boolean {
  if (isAdmin(user)) {
    return true;
  }
  return user.roles.some(
    (role) =>
      role.code === 'LEADER' &&
      role.scopeType === RoleScopeType.DEPARTMENT &&
      role.scopeId === departmentId,
  );
}
