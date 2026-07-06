import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { AccountStatus, ApprovalAction, ApprovalStatus } from '@prisma/client';
import { AuthenticatedUser } from '../../common/interfaces/authenticated-user.interface';
import { canAccessDepartment, isAdmin } from '../../common/utils/scope.util';
import { PaginationMeta } from '../../common/interfaces/api-response.interface';
import { PrismaService } from '../../database/prisma.service';
import { QueryAccountsDto } from './dto/query-accounts.dto';

@Injectable()
export class ApprovalsService {
  constructor(private readonly prisma: PrismaService) {}

  async findAccounts(actor: AuthenticatedUser, query: QueryAccountsDto) {
    const page = Number(query.page ?? 1);
    const limit = Number(query.limit ?? 20);
    const scopedDepartmentIds = isAdmin(actor)
      ? query.departmentId
        ? [query.departmentId]
        : undefined
      : actor.roles
          .filter((role) => role.code === 'LEADER' && role.scopeId)
          .map((role) => role.scopeId as string);

    const where = {
      status: query.status,
      requestedDepartmentId: scopedDepartmentIds ? { in: scopedDepartmentIds } : undefined,
      user: query.search
        ? {
            OR: [
              { phone: { contains: query.search, mode: 'insensitive' as const } },
              { userCode: { contains: query.search, mode: 'insensitive' as const } },
              { profile: { fullName: { contains: query.search, mode: 'insensitive' as const } } },
            ],
          }
        : undefined,
    };
    const [items, total] = await Promise.all([
      this.prisma.userApprovalRequest.findMany({
        where,
        include: {
          user: { include: { profile: true } },
          requestedDepartment: true,
          histories: true,
        },
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.userApprovalRequest.count({ where }),
    ]);
    const pagination: PaginationMeta = {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    };
    return { items, pagination };
  }

  async approve(actor: AuthenticatedUser, id: string) {
    return this.prisma.$transaction(async (tx) => {
      const request = await tx.userApprovalRequest.findUnique({
        where: { id },
        include: { user: true },
      });
      if (!request) {
        throw new NotFoundException({ code: 'APPROVAL_NOT_FOUND', message: 'Khong tim thay yeu cau duyet' });
      }
      this.ensurePendingAndScoped(actor, request.status, request.requestedDepartmentId);
      await tx.userApprovalRequest.update({
        where: { id },
        data: { status: ApprovalStatus.APPROVED, decidedByUserId: actor.id, decidedAt: new Date() },
      });
      await tx.user.update({
        where: { id: request.userId },
        data: {
          approvalStatus: ApprovalStatus.APPROVED,
          accountStatus: AccountStatus.ACTIVE,
          isActive: true,
        },
      });
      await tx.departmentMember.create({
        data: { userId: request.userId, departmentId: request.requestedDepartmentId },
      });
      await tx.approvalHistory.create({
        data: { approvalRequestId: id, actorUserId: actor.id, action: ApprovalAction.APPROVED },
      });
      await tx.auditLog.create({
        data: {
          actorUserId: actor.id,
          action: 'approval.account.approve',
          entityType: 'UserApprovalRequest',
          entityId: id,
        },
      });
      return { approved: true };
    });
  }

  async reject(actor: AuthenticatedUser, id: string, reason: string) {
    return this.prisma.$transaction(async (tx) => {
      const request = await tx.userApprovalRequest.findUnique({ where: { id } });
      if (!request) {
        throw new NotFoundException({ code: 'APPROVAL_NOT_FOUND', message: 'Khong tim thay yeu cau duyet' });
      }
      this.ensurePendingAndScoped(actor, request.status, request.requestedDepartmentId);
      await tx.userApprovalRequest.update({
        where: { id },
        data: {
          status: ApprovalStatus.REJECTED,
          rejectionReason: reason,
          decidedByUserId: actor.id,
          decidedAt: new Date(),
        },
      });
      await tx.user.update({
        where: { id: request.userId },
        data: { approvalStatus: ApprovalStatus.REJECTED, isActive: false },
      });
      await tx.approvalHistory.create({
        data: { approvalRequestId: id, actorUserId: actor.id, action: ApprovalAction.REJECTED, reason },
      });
      await tx.auditLog.create({
        data: {
          actorUserId: actor.id,
          action: 'approval.account.reject',
          entityType: 'UserApprovalRequest',
          entityId: id,
          metadata: { reason },
        },
      });
      return { rejected: true };
    });
  }

  private ensurePendingAndScoped(
    actor: AuthenticatedUser,
    status: ApprovalStatus,
    departmentId: string,
  ): void {
    if (status !== ApprovalStatus.PENDING) {
      throw new ForbiddenException({ code: 'APPROVAL_NOT_PENDING', message: 'Yeu cau khong con cho duyet' });
    }
    if (!canAccessDepartment(actor, departmentId)) {
      throw new ForbiddenException({
        code: 'SCOPE_DENIED',
        message: 'Ban khong co quyen duyet phong ban nay',
      });
    }
  }
}
