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
  async findAll(@Query('page', new DefaultValuePipe(1), ParseIntPipe) page: number) {
    const limit = 20;
    const total = await this.prisma.deletionAudit.count();
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const currentPage = Math.min(totalPages, Math.max(1, page));
    const items = await this.prisma.deletionAudit.findMany({
      skip: (currentPage - 1) * limit,
      take: limit,
      orderBy: [{ deletedAt: 'desc' }, { id: 'desc' }],
    });
    return { items, page: currentPage, totalPages };
  }
}
