import { Body, Controller, Get, Param, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Permissions } from '../../common/decorators/permissions.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { AuthenticatedUser } from '../../common/interfaces/authenticated-user.interface';
import { ApprovalsService } from './approvals.service';
import { QueryAccountsDto } from './dto/query-accounts.dto';
import { RejectAccountDto } from './dto/reject-account.dto';

@ApiTags('Approvals')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller('approvals')
export class ApprovalsController {
  constructor(private readonly approvalsService: ApprovalsService) {}

  @Permissions('approval.read')
  @Get('accounts')
  findAccounts(@CurrentUser() user: AuthenticatedUser, @Query() query: QueryAccountsDto) {
    return this.approvalsService.findAccounts(user, query);
  }

  @Permissions('approval.approve', 'employee.approve')
  @Post('accounts/:id/approve')
  approve(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.approvalsService.approve(user, id);
  }

  @Permissions('approval.reject', 'employee.approve')
  @Post('accounts/:id/reject')
  reject(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string, @Body() dto: RejectAccountDto) {
    return this.approvalsService.reject(user, id, dto.reason);
  }
}
