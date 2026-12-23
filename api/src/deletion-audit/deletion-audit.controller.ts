import { adminFilters, AdminListQuery, filteredPage, orderedRows } from 'src/utils/admin-list-filters';
import { Controller, DefaultValuePipe, Get, ParseIntPipe, Query, UseGuards } from '@nestjs/common';
import { Role } from '@prisma/client';
import { Roles } from 'src/decorators/roles.decorator';
import { JwtAuthGuard } from 'src/guards/jwt-auth.guard';
import { RoleGuard } from 'src/guards/role.guard';
import { PrismaService } from 'src/prisma.service';

@Controller('deletion-audit')
@UseGuards(JwtAuthGuard, RoleGuard)
@Roles(Role.ADMIN)
export class DeletionAuditController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  async findAll(@Query('page', new DefaultValuePipe(1), ParseIntPipe) page: number, @Query() filters: AdminListQuery = {}) {
    const limit = 20;
    const filtered = await filteredPage(this.prisma.deletionAudit, adminFilters.audit(filters), { deletedAt: -1 }, Math.max(1, page), limit, [], true);
    const total = filtered ? filtered.total : await this.prisma.deletionAudit.count();
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const currentPage = filtered ? filtered.page : Math.min(totalPages, Math.max(1, page));
    const items = await this.prisma.deletionAudit.findMany({
      ...(filtered ? { where: { id: { in: filtered.ids } } } : {}),
      skip: filtered ? 0 : (currentPage - 1) * limit,
      take: limit,
      orderBy: [{ deletedAt: 'desc' }, { id: 'desc' }],
    });
    return { items: orderedRows(items, filtered), page: currentPage, totalPages };
  }
}
