import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { CreateDepartmentDto } from './dto/create-department.dto';
import { UpdateDepartmentDto } from './dto/update-department.dto';

@Injectable()
export class DepartmentsService {
  constructor(private readonly prisma: PrismaService) {}

  create(dto: CreateDepartmentDto) {
    return this.prisma.department.create({ data: dto });
  }

  findAll() {
    return this.prisma.department.findMany({
      where: { deletedAt: null },
      orderBy: { name: 'asc' },
      include: { company: true, branch: true, leader: { select: { id: true, userCode: true, phone: true } } },
    });
  }

  async findOne(id: string) {
    const department = await this.prisma.department.findFirst({
      where: { id, deletedAt: null },
      include: { company: true, branch: true, parent: true, children: true },
    });
    if (!department) {
      throw new NotFoundException({ code: 'DEPARTMENT_NOT_FOUND', message: 'Khong tim thay phong ban' });
    }
    return department;
  }

  update(id: string, dto: UpdateDepartmentDto) {
    return this.prisma.department.update({ where: { id }, data: dto });
  }

  async remove(id: string) {
    const activeMembers = await this.prisma.departmentMember.count({
      where: { departmentId: id, leftAt: null },
    });
    if (activeMembers > 0) {
      throw new BadRequestException({
        code: 'DEPARTMENT_HAS_MEMBERS',
        message: 'Khong the xoa phong ban con nhan vien',
      });
    }
    return this.prisma.department.update({
      where: { id },
      data: { deletedAt: new Date(), isActive: false },
    });
  }
}
