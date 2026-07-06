import { ForbiddenException } from '@nestjs/common';
import { AccountStatus, ApprovalStatus, RoleScopeType } from '@prisma/client';
import { AuthenticatedUser } from '../../common/interfaces/authenticated-user.interface';
import { PrismaService } from '../../database/prisma.service';
import { ApprovalsService } from './approvals.service';

describe('ApprovalsService approve', () => {
  const leader: AuthenticatedUser = {
    id: 'leader',
    phone: '091',
    roles: [{ code: 'LEADER', scopeType: RoleScopeType.DEPARTMENT, scopeId: 'media' }],
    permissions: ['approval.approve', 'employee.approve'],
  };

  it('approves pending request in scope with transaction writes', async () => {
    const tx = {
      userApprovalRequest: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'request',
          userId: 'employee',
          requestedDepartmentId: 'media',
          status: ApprovalStatus.PENDING,
          user: {},
        }),
        update: jest.fn().mockResolvedValue({}),
      },
      user: { update: jest.fn().mockResolvedValue({}) },
      departmentMember: { create: jest.fn().mockResolvedValue({}) },
      approvalHistory: { create: jest.fn().mockResolvedValue({}) },
      auditLog: { create: jest.fn().mockResolvedValue({}) },
    };
    const prisma = {
      $transaction: jest.fn((callback: (client: typeof tx) => Promise<unknown>) => callback(tx)),
    } as unknown as PrismaService;
    const service = new ApprovalsService(prisma);

    await expect(service.approve(leader, 'request')).resolves.toEqual({ approved: true });
    expect(tx.user.update).toHaveBeenCalledWith({
      where: { id: 'employee' },
      data: {
        approvalStatus: ApprovalStatus.APPROVED,
        accountStatus: AccountStatus.ACTIVE,
        isActive: true,
      },
    });
    expect(tx.departmentMember.create).toHaveBeenCalledWith({
      data: { userId: 'employee', departmentId: 'media' },
    });
  });

  it('denies leader cross-department approval', async () => {
    const tx = {
      userApprovalRequest: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'request',
          userId: 'employee',
          requestedDepartmentId: 'marketing',
          status: ApprovalStatus.PENDING,
          user: {},
        }),
      },
    };
    const prisma = {
      $transaction: jest.fn((callback: (client: typeof tx) => Promise<unknown>) => callback(tx)),
    } as unknown as PrismaService;
    const service = new ApprovalsService(prisma);

    await expect(service.approve(leader, 'request')).rejects.toBeInstanceOf(ForbiddenException);
  });
});
