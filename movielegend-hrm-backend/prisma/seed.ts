import {
  AccountStatus,
  ApprovalStatus,
  EmploymentStatus,
  PrismaClient,
  RoleScopeType,
} from '@prisma/client';
import * as bcrypt from 'bcrypt';

const prisma = new PrismaClient();

const permissions = [
  'user.read',
  'user.update',
  'user.manage',
  'employee.read',
  'employee.update',
  'employee.approve',
  'department.create',
  'department.read',
  'department.update',
  'department.delete',
  'role.assign',
  'permission.read',
  'approval.read',
  'approval.approve',
  'approval.reject',
  'face.read',
  'face.approve',
];

const rolePermissionMap: Record<string, string[]> = {
  ADMIN: permissions,
  LEADER: [
    'user.read',
    'employee.read',
    'employee.update',
    'employee.approve',
    'department.read',
    'approval.read',
    'approval.approve',
    'approval.reject',
    'face.read',
  ],
  EMPLOYEE: ['employee.read', 'department.read', 'face.read'],
  HR: ['user.read', 'employee.read', 'employee.update', 'approval.read'],
  ACCOUNTANT: ['user.read', 'employee.read'],
  WAREHOUSE_MANAGER: ['user.read', 'employee.read'],
};

async function main(): Promise<void> {
  const company = await prisma.company.upsert({
    where: { code: 'MOVIE_LEGEND' },
    create: { code: 'MOVIE_LEGEND', name: 'Movie Legend' },
    update: { name: 'Movie Legend', isActive: true },
  });

  await prisma.department.upsert({
    where: { companyId_code: { companyId: company.id, code: 'GENERAL' } },
    create: { companyId: company.id, code: 'GENERAL', name: 'General' },
    update: { name: 'General', isActive: true, deletedAt: null },
  });

  for (const permissionCode of permissions) {
    await prisma.permission.upsert({
      where: { code: permissionCode },
      create: { code: permissionCode, name: permissionCode },
      update: { name: permissionCode, deletedAt: null },
    });
  }

  for (const roleCode of Object.keys(rolePermissionMap)) {
    const role = await prisma.role.upsert({
      where: { code: roleCode },
      create: { code: roleCode, name: roleCode },
      update: { name: roleCode, deletedAt: null },
    });
    for (const permissionCode of rolePermissionMap[roleCode]) {
      const permission = await prisma.permission.findUniqueOrThrow({ where: { code: permissionCode } });
      await prisma.rolePermission.upsert({
        where: { roleId_permissionId: { roleId: role.id, permissionId: permission.id } },
        create: { roleId: role.id, permissionId: permission.id },
        update: {},
      });
    }
  }

  const adminPhone = process.env.SEED_ADMIN_PHONE;
  const adminPassword = process.env.SEED_ADMIN_PASSWORD;
  const adminEmail = process.env.SEED_ADMIN_EMAIL;
  if (!adminPhone || !adminPassword) {
    console.warn('Skip seed admin: SEED_ADMIN_PHONE va SEED_ADMIN_PASSWORD bat buoc.');
    return;
  }

  const rows = await prisma.$queryRaw<{ nextval: bigint }[]>`SELECT nextval('user_code_seq')`;
  const userCode = `NV${Number(rows[0]?.nextval ?? 1)
    .toString()
    .padStart(6, '0')}`;
  const adminRole = await prisma.role.findUniqueOrThrow({ where: { code: 'ADMIN' } });
  const admin = await prisma.user.upsert({
    where: { phone: adminPhone },
    create: {
      userCode,
      phone: adminPhone,
      email: adminEmail,
      passwordHash: await bcrypt.hash(adminPassword, 12),
      accountStatus: AccountStatus.ACTIVE,
      approvalStatus: ApprovalStatus.APPROVED,
      isActive: true,
      roles: { create: { roleId: adminRole.id, scopeType: RoleScopeType.GLOBAL } },
      profile: {
        create: {
          fullName: 'Movie Legend Admin',
          idCardNumber: `ADMIN-${adminPhone}`,
          employmentStatus: EmploymentStatus.OFFICIAL,
        },
      },
    },
    update: {
      email: adminEmail,
      accountStatus: AccountStatus.ACTIVE,
      approvalStatus: ApprovalStatus.APPROVED,
      isActive: true,
    },
  });
  const existingAdminRole = await prisma.userRole.findFirst({
    where: { userId: admin.id, roleId: adminRole.id, scopeType: RoleScopeType.GLOBAL, scopeId: null },
  });
  if (existingAdminRole) {
    await prisma.userRole.update({ where: { id: existingAdminRole.id }, data: { deletedAt: null } });
  } else {
    await prisma.userRole.create({
      data: { userId: admin.id, roleId: adminRole.id, scopeType: RoleScopeType.GLOBAL },
    });
  }
}

main()
  .then(async () => {
    await prisma.$disconnect();
  })
  .catch(async (error: unknown) => {
    console.error(error);
    await prisma.$disconnect();
    process.exit(1);
  });
