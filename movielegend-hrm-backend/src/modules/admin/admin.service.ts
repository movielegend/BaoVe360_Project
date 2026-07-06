import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { AccountStatus, RoleScopeType } from '@prisma/client';
import { AuthenticatedUser } from '../../common/interfaces/authenticated-user.interface';
import { PrismaService } from '../../database/prisma.service';
import { LeaderAssignmentDto } from './dto/leader-assignment.dto';
import { QueryUsersDto } from './dto/query-users.dto';
import { UpdateUserDto } from './dto/update-user.dto';

@Injectable()
export class AdminService {
  constructor(private readonly prisma: PrismaService) {}

  async assignLeader(actor: AuthenticatedUser, dto: LeaderAssignmentDto) {
    return this.prisma.$transaction(async (tx) => {
      const [user, department, leaderRole] = await Promise.all([
        tx.user.findFirst({ where: { id: dto.userId, accountStatus: AccountStatus.ACTIVE, isActive: true } }),
        tx.department.findFirst({ where: { id: dto.departmentId, deletedAt: null, isActive: true } }),
        tx.role.findUnique({ where: { code: 'LEADER' } }),
      ]);
      if (!user) throw new BadRequestException({ code: 'USER_NOT_ACTIVE', message: 'User chua ACTIVE' });
      if (!department) throw new BadRequestException({ code: 'DEPARTMENT_NOT_FOUND', message: 'Phong ban khong ton tai' });
      if (!leaderRole) throw new BadRequestException({ code: 'ROLE_NOT_FOUND', message: 'Role LEADER chua duoc seed' });

      const assignment = await tx.userRole.upsert({
        where: {
          userId_roleId_scopeType_scopeId: {
            userId: dto.userId,
            roleId: leaderRole.id,
            scopeType: RoleScopeType.DEPARTMENT,
            scopeId: dto.departmentId,
          },
        },
        create: {
          userId: dto.userId,
          roleId: leaderRole.id,
          scopeType: RoleScopeType.DEPARTMENT,
          scopeId: dto.departmentId,
        },
        update: { deletedAt: null },
      });
      if (dto.primary !== false) {
        await tx.department.update({ where: { id: dto.departmentId }, data: { leaderUserId: dto.userId } });
      }
      await tx.auditLog.create({
        data: {
          actorUserId: actor.id,
          action: 'admin.leader.assign',
          entityType: 'UserRole',
          entityId: assignment.id,
        },
      });
      return assignment;
    });
  }

  async revokeLeader(actor: AuthenticatedUser, id: string) {
    const assignment = await this.prisma.userRole.update({
      where: { id },
      data: { deletedAt: new Date() },
    });
    await this.prisma.auditLog.create({
      data: {
        actorUserId: actor.id,
        action: 'admin.leader.revoke',
        entityType: 'UserRole',
        entityId: id,
      },
    });
    return assignment;
  }

  async findUsers(query: QueryUsersDto) {
    const page = Number(query.page ?? 1);
    const limit = Number(query.limit ?? 20);
    const where = {
      deletedAt: null,
      accountStatus: query.accountStatus,
      approvalStatus: query.approvalStatus,
      isActive: query.isActive === undefined ? undefined : query.isActive === 'true',
      roles: query.role
        ? { some: { role: { code: query.role }, deletedAt: null } }
        : undefined,
      departmentMembers: query.departmentId
        ? { some: { departmentId: query.departmentId, leftAt: null } }
        : undefined,
      OR: query.search
        ? [
            { phone: { contains: query.search, mode: 'insensitive' as const } },
            { userCode: { contains: query.search, mode: 'insensitive' as const } },
            { email: { contains: query.search, mode: 'insensitive' as const } },
            { profile: { fullName: { contains: query.search, mode: 'insensitive' as const } } },
          ]
        : undefined,
    };
    const [items, total] = await Promise.all([
      this.prisma.user.findMany({
        where,
        select: {
          id: true,
          userCode: true,
          phone: true,
          email: true,
          accountStatus: true,
          approvalStatus: true,
          isActive: true,
          profile: true,
          roles: { include: { role: true } },
          departmentMembers: { include: { department: true } },
        },
        skip: (page - 1) * limit,
        take: limit,
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.user.count({ where }),
    ]);
    return { items, pagination: { page, limit, total, totalPages: Math.ceil(total / limit) } };
  }

  async findUser(id: string) {
    const user = await this.prisma.user.findUnique({
      where: { id },
      select: {
        id: true,
        userCode: true,
        phone: true,
        email: true,
        accountStatus: true,
        approvalStatus: true,
        isActive: true,
        lastLoginAt: true,
        profile: true,
        roles: { include: { role: true } },
        departmentMembers: { include: { department: true } },
      },
    });
    if (!user) throw new NotFoundException({ code: 'USER_NOT_FOUND', message: 'Khong tim thay user' });
    return user;
  }

  async updateUser(actor: AuthenticatedUser, id: string, dto: UpdateUserDto) {
    return this.prisma.$transaction(async (tx) => {
      const user = await tx.user.update({
        where: { id },
        data: {
          phone: dto.phone,
          email: dto.email,
          accountStatus: dto.accountStatus,
          isActive: dto.isActive,
          profile: dto.fullName || dto.positionId
            ? { update: { fullName: dto.fullName, positionId: dto.positionId } }
            : undefined,
        },
      });
      if (dto.departmentId) {
        await tx.departmentMember.updateMany({
          where: { userId: id, leftAt: null },
          data: { leftAt: new Date() },
        });
        await tx.departmentMember.create({ data: { userId: id, departmentId: dto.departmentId } });
      }
      await tx.auditLog.create({
        data: { actorUserId: actor.id, action: 'admin.user.update', entityType: 'User', entityId: id },
      });
      return user;
    });
  }
}
