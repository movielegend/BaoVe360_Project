import { RoleScopeType } from '@prisma/client';

export interface AuthenticatedRole {
  code: string;
  scopeType: RoleScopeType;
  scopeId: string | null;
}

export interface AuthenticatedUser {
  id: string;
  phone: string;
  roles: AuthenticatedRole[];
  permissions: string[];
}
