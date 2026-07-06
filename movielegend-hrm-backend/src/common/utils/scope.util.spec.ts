import { RoleScopeType } from '@prisma/client';
import { AuthenticatedUser } from '../interfaces/authenticated-user.interface';
import { canAccessDepartment } from './scope.util';

describe('permission scope', () => {
  it('allows admin to access any department', () => {
    const user: AuthenticatedUser = {
      id: 'admin',
      phone: '090',
      roles: [{ code: 'ADMIN', scopeType: RoleScopeType.GLOBAL, scopeId: null }],
      permissions: [],
    };

    expect(canAccessDepartment(user, 'marketing')).toBe(true);
  });

  it('denies leader cross-department access', () => {
    const user: AuthenticatedUser = {
      id: 'leader',
      phone: '091',
      roles: [{ code: 'LEADER', scopeType: RoleScopeType.DEPARTMENT, scopeId: 'media' }],
      permissions: ['employee.approve'],
    };

    expect(canAccessDepartment(user, 'marketing')).toBe(false);
  });
});
