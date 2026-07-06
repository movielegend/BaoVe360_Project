import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import {
  AccountStatus,
  ApprovalAction,
  ApprovalStatus,
  FacePoseType,
  Prisma,
  RoleScopeType,
} from '@prisma/client';
import * as bcrypt from 'bcrypt';
import { StringValue } from 'ms';
import { PrismaService } from '../../database/prisma.service';
import { AuthenticatedUser } from '../../common/interfaces/authenticated-user.interface';
import { parseDurationToMs } from '../../common/utils/token-time.util';
import { LoginDto } from './dto/login.dto';
import { RefreshDto } from './dto/refresh.dto';
import { RegisterDto } from './dto/register.dto';

export interface JwtPayload {
  sub: string;
  phone: string;
}

export interface AuthResponseUser {
  id: string;
  userCode: string;
  fullName: string;
  phone: string;
  email: string | null;
  avatarUrl: string | null;
  roles: string[];
  permissions: string[];
  department: { id: string; name: string; code: string } | null;
  position: { id: string; name: string; code: string } | null;
  hasFaceData: boolean;
}

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly config: ConfigService,
  ) {}

  async register(dto: RegisterDto): Promise<{ id: string; userCode: string; approvalStatus: ApprovalStatus }> {
    this.validateFaceImages(dto.faceImages.map((image) => image.poseType));
    const passwordHash = await bcrypt.hash(dto.password, 12);

    return this.prisma.$transaction(async (tx) => {
      const [existingPhone, existingIdCard, department] = await Promise.all([
        tx.user.findUnique({ where: { phone: dto.phone } }),
        tx.employeeProfile.findUnique({ where: { idCardNumber: dto.idCardNumber } }),
        tx.department.findFirst({
          where: { id: dto.requestedDepartmentId, isActive: true, deletedAt: null },
        }),
      ]);
      if (existingPhone) {
        throw new ConflictException({ code: 'DUPLICATE_PHONE', message: 'So dien thoai da ton tai' });
      }
      if (existingIdCard) {
        throw new ConflictException({ code: 'DUPLICATE_ID_CARD', message: 'CCCD da ton tai' });
      }
      if (!department) {
        throw new BadRequestException({
          code: 'DEPARTMENT_NOT_FOUND',
          message: 'Phong ban khong ton tai hoac da ngung hoat dong',
        });
      }

      const userCode = await this.nextUserCode(tx);
      const employeeRole = await tx.role.findUniqueOrThrow({ where: { code: 'EMPLOYEE' } });
      const user = await tx.user.create({
        data: {
          userCode,
          phone: dto.phone,
          email: dto.email,
          passwordHash,
          accountStatus: AccountStatus.PENDING,
          approvalStatus: ApprovalStatus.PENDING,
          isActive: false,
          roles: {
            create: {
              roleId: employeeRole.id,
              scopeType: RoleScopeType.GLOBAL,
            },
          },
        },
      });
      const profile = await tx.employeeProfile.create({
        data: {
          userId: user.id,
          fullName: dto.fullName,
          dateOfBirth: dto.dateOfBirth ? new Date(dto.dateOfBirth) : undefined,
          gender: dto.gender,
          idCardNumber: dto.idCardNumber,
          avatarUrl: dto.avatar,
        },
      });
      const faceProfile = await tx.faceProfile.create({ data: { profileId: profile.id } });
      await tx.faceRegistrationImage.createMany({
        data: dto.faceImages.map((image) => ({
          faceProfileId: faceProfile.id,
          poseType: image.poseType,
          imageUrl: image.imageUrl,
        })),
      });
      const approvalRequest = await tx.userApprovalRequest.create({
        data: {
          userId: user.id,
          requestedDepartmentId: dto.requestedDepartmentId,
        },
      });
      await tx.approvalHistory.create({
        data: {
          approvalRequestId: approvalRequest.id,
          action: ApprovalAction.CREATED,
        },
      });
      await tx.auditLog.create({
        data: {
          action: 'auth.register',
          entityType: 'User',
          entityId: user.id,
          metadata: { requestedDepartmentId: dto.requestedDepartmentId },
        },
      });
      return { id: user.id, userCode: user.userCode, approvalStatus: user.approvalStatus };
    });
  }

  async login(dto: LoginDto, meta?: { userAgent?: string; ipAddress?: string }) {
    const user = await this.prisma.user.findUnique({
      where: { phone: dto.phone },
      include: this.userInclude(),
    });
    if (!user || !(await bcrypt.compare(dto.password, user.passwordHash))) {
      throw new UnauthorizedException({
        code: 'INVALID_CREDENTIALS',
        message: 'So dien thoai hoac mat khau khong dung',
      });
    }
    this.ensureLoginAllowed(user.approvalStatus, user.accountStatus, user.isActive);
    await this.prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
    const tokens = await this.issueTokens(user.id, user.phone, meta);
    return { ...tokens, user: this.toAuthUser(user) };
  }

  async refresh(dto: RefreshDto, meta?: { userAgent?: string; ipAddress?: string }) {
    if (!dto.refreshToken) {
      throw new UnauthorizedException({ code: 'UNAUTHORIZED', message: 'Refresh token bat buoc' });
    }
    const secret = this.config.getOrThrow<string>('jwt.refreshSecret');
    const payload = await this.jwtService.verifyAsync<JwtPayload>(dto.refreshToken, { secret });
    const session = await this.prisma.refreshSession.findFirst({
      where: { userId: payload.sub, revokedAt: null, expiresAt: { gt: new Date() } },
      orderBy: { createdAt: 'desc' },
    });
    if (!session || !(await bcrypt.compare(dto.refreshToken, session.tokenHash))) {
      throw new UnauthorizedException({ code: 'UNAUTHORIZED', message: 'Refresh token khong hop le' });
    }
    await this.prisma.refreshSession.update({ where: { id: session.id }, data: { revokedAt: new Date() } });
    return this.issueTokens(payload.sub, payload.phone, meta);
  }

  async logout(dto: RefreshDto): Promise<{ revoked: boolean }> {
    if (!dto.refreshToken) {
      return { revoked: false };
    }
    const session = await this.findRefreshSessionByToken(dto.refreshToken);
    if (!session) {
      return { revoked: false };
    }
    await this.prisma.refreshSession.update({ where: { id: session.id }, data: { revokedAt: new Date() } });
    return { revoked: true };
  }

  async me(userId: string) {
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      include: this.userInclude(),
    });
    return {
      accountStatus: user.accountStatus,
      approvalStatus: user.approvalStatus,
      user: this.toAuthUser(user),
      profile: user.profile,
    };
  }

  async validateJwtUser(userId: string): Promise<AuthenticatedUser | null> {
    const user = await this.prisma.user.findFirst({
      where: { id: userId, deletedAt: null, isActive: true },
      include: {
        roles: {
          where: { deletedAt: null },
          include: { role: { include: { permissions: { include: { permission: true } } } } },
        },
      },
    });
    if (!user) return null;
    const permissions = new Set<string>();
    const roles = user.roles.map((userRole) => {
      userRole.role.permissions.forEach((rp) => permissions.add(rp.permission.code));
      return {
        code: userRole.role.code,
        scopeType: userRole.scopeType,
        scopeId: userRole.scopeId,
      };
    });
    return { id: user.id, phone: user.phone, roles, permissions: [...permissions] };
  }

  private validateFaceImages(poses: FacePoseType[]): void {
    const required = [FacePoseType.FRONT, FacePoseType.LEFT, FacePoseType.RIGHT];
    const missing = required.find((pose) => !poses.includes(pose));
    if (missing) {
      throw new BadRequestException({
        code: `MISSING_FACE_${missing}`,
        message: `Thieu anh khuon mat ${missing}`,
      });
    }
  }

  private async nextUserCode(tx: Prisma.TransactionClient): Promise<string> {
    const rows = await tx.$queryRaw<{ nextval: bigint }[]>`SELECT nextval('user_code_seq')`;
    const value = Number(rows[0]?.nextval ?? 1);
    return `NV${value.toString().padStart(6, '0')}`;
  }

  private ensureLoginAllowed(
    approvalStatus: ApprovalStatus,
    accountStatus: AccountStatus,
    isActive: boolean,
  ): void {
    if (approvalStatus === ApprovalStatus.PENDING) {
      throw new ForbiddenException({
        code: 'ACCOUNT_PENDING_APPROVAL',
        message: 'Tai khoan dang cho duyet',
      });
    }
    if (approvalStatus === ApprovalStatus.REJECTED) {
      throw new ForbiddenException({ code: 'ACCOUNT_REJECTED', message: 'Tai khoan da bi tu choi' });
    }
    if (accountStatus === AccountStatus.SUSPENDED) {
      throw new ForbiddenException({ code: 'ACCOUNT_SUSPENDED', message: 'Tai khoan da bi khoa' });
    }
    if (!isActive || accountStatus !== AccountStatus.ACTIVE) {
      throw new ForbiddenException({ code: 'ACCOUNT_INACTIVE', message: 'Tai khoan chua hoat dong' });
    }
  }

  private async issueTokens(
    userId: string,
    phone: string,
    meta?: { userAgent?: string; ipAddress?: string },
  ): Promise<{ accessToken: string; refreshToken: string }> {
    const payload: JwtPayload = { sub: userId, phone };
    const accessToken = await this.jwtService.signAsync(payload, {
      secret: this.config.getOrThrow<string>('jwt.accessSecret'),
      expiresIn: this.config.getOrThrow<StringValue>('jwt.accessExpiresIn'),
    });
    const refreshToken = await this.jwtService.signAsync(payload, {
      secret: this.config.getOrThrow<string>('jwt.refreshSecret'),
      expiresIn: this.config.getOrThrow<StringValue>('jwt.refreshExpiresIn'),
    });
    await this.prisma.refreshSession.create({
      data: {
        userId,
        tokenHash: await bcrypt.hash(refreshToken, 12),
        userAgent: meta?.userAgent,
        ipAddress: meta?.ipAddress,
        expiresAt: new Date(
          Date.now() + parseDurationToMs(this.config.getOrThrow<string>('jwt.refreshExpiresIn')),
        ),
      },
    });
    return { accessToken, refreshToken };
  }

  private async findRefreshSessionByToken(token: string) {
    const sessions = await this.prisma.refreshSession.findMany({ where: { revokedAt: null } });
    for (const session of sessions) {
      if (await bcrypt.compare(token, session.tokenHash)) {
        return session;
      }
    }
    return null;
  }

  private userInclude() {
    return {
      profile: {
        include: {
          position: true,
          faceProfile: { include: { images: true } },
        },
      },
      roles: {
        where: { deletedAt: null },
        include: {
          role: { include: { permissions: { include: { permission: true } } } },
        },
      },
      departmentMembers: {
        where: { leftAt: null },
        include: { department: true },
      },
    } satisfies Prisma.UserInclude;
  }

  private toAuthUser(user: Prisma.UserGetPayload<{ include: ReturnType<AuthService['userInclude']> }>): AuthResponseUser {
    const permissions = new Set<string>();
    const roles = user.roles.map((userRole) => {
      userRole.role.permissions.forEach((rp) => permissions.add(rp.permission.code));
      return userRole.role.code;
    });
    const primaryDepartment = user.departmentMembers[0]?.department ?? null;
    return {
      id: user.id,
      userCode: user.userCode,
      fullName: user.profile?.fullName ?? '',
      phone: user.phone,
      email: user.email,
      avatarUrl: user.profile?.avatarUrl ?? null,
      roles,
      permissions: [...permissions],
      department: primaryDepartment
        ? { id: primaryDepartment.id, name: primaryDepartment.name, code: primaryDepartment.code }
        : null,
      position: user.profile?.position
        ? { id: user.profile.position.id, name: user.profile.position.name, code: user.profile.position.code }
        : null,
      hasFaceData: Boolean(user.profile?.faceProfile?.images.length),
    };
  }
}
