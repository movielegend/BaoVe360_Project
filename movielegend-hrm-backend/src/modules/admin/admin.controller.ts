import { Body, Controller, Delete, Get, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Permissions } from '../../common/decorators/permissions.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { AuthenticatedUser } from '../../common/interfaces/authenticated-user.interface';
import { AdminService } from './admin.service';
import { LeaderAssignmentDto } from './dto/leader-assignment.dto';
import { QueryUsersDto } from './dto/query-users.dto';
import { UpdateUserDto } from './dto/update-user.dto';

@ApiTags('Users')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller('admin')
export class AdminController {
  constructor(private readonly adminService: AdminService) {}

  @Permissions('role.assign')
  @Post('leader-assignments')
  assignLeader(@CurrentUser() user: AuthenticatedUser, @Body() dto: LeaderAssignmentDto) {
    return this.adminService.assignLeader(user, dto);
  }

  @Permissions('role.assign')
  @Delete('leader-assignments/:id')
  revokeLeader(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.adminService.revokeLeader(user, id);
  }

  @Permissions('user.read')
  @Get('users')
  findUsers(@Query() query: QueryUsersDto) {
    return this.adminService.findUsers(query);
  }

  @Permissions('user.read')
  @Get('users/:id')
  findUser(@Param('id') id: string) {
    return this.adminService.findUser(id);
  }

  @Permissions('user.update')
  @Patch('users/:id')
  updateUser(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string, @Body() dto: UpdateUserDto) {
    return this.adminService.updateUser(user, id, dto);
  }
}
