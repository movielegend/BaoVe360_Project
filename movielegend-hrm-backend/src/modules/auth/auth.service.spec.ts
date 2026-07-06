import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { AccountStatus, ApprovalStatus } from '@prisma/client';
import * as bcrypt from 'bcrypt';
import { PrismaService } from '../../database/prisma.service';
import { AuthService } from './auth.service';

describe('AuthService login', () => {
  const jwtService = { signAsync: jest.fn() } as unknown as JwtService;
  const config = { getOrThrow: jest.fn() } as unknown as ConfigService;

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('denies pending account login', async () => {
    const passwordHash = await bcrypt.hash('password123', 4);
    const prisma = {
      user: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'u1',
          phone: '0900000000',
          passwordHash,
          approvalStatus: ApprovalStatus.PENDING,
          accountStatus: AccountStatus.PENDING,
          isActive: false,
        }),
      },
    } as unknown as PrismaService;
    const service = new AuthService(prisma, jwtService, config);

    await expect(service.login({ phone: '0900000000', password: 'password123' })).rejects.toMatchObject({
      response: { code: 'ACCOUNT_PENDING_APPROVAL' },
    });
  });

  it('rejects invalid credentials without exposing passwordHash', async () => {
    const prisma = {
      user: {
        findUnique: jest.fn().mockResolvedValue(null),
      },
    } as unknown as PrismaService;
    const service = new AuthService(prisma, jwtService, config);

    await expect(service.login({ phone: '0900000000', password: 'password123' })).rejects.toMatchObject({
      response: { code: 'INVALID_CREDENTIALS' },
    });
  });
});
