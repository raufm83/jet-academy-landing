import {
  BadRequestException, Body, Controller, DefaultValuePipe, Delete,
  ForbiddenException, Get, Headers, HttpCode, ParseIntPipe, Post, Put, Query, UseGuards,
} from '@nestjs/common';
import { Prisma, Role } from '@prisma/client';
import { timingSafeEqual } from 'node:crypto';
import { Roles } from '../decorators/roles.decorator';
import { JwtAuthGuard } from '../guards/jwt-auth.guard';
import { RoleGuard } from '../guards/role.guard';
import { PrismaService } from '../prisma.service';

function publicPath(value: unknown, allowRoot = false): string {
  if (typeof value !== 'string' || value.length > 1024 ||
      !/^\/(?!\/)/.test(value) || /[\\?#\s\u0000-\u001f\u007f]/u.test(value)) {
    throw new BadRequestException('Use a same-site path, for example /az/blog');
  }
  let decoded: string;
  try {
    decoded = decodeURIComponent(value);
  } catch {
    throw new BadRequestException('Invalid URL encoding');
  }
  const url = new URL(value, 'https://jetacademy.az');
  const path = url.pathname.replace(/\/+$/, '') || '/';
  if (url.pathname !== value ||
      decoded.startsWith('//') ||
      /^\/(?:robots\.txt|favicon\.ico|sitemap(?:-[^/]*)?\.xml)$/i.test(decoded) || /[\\?#\s\u0000-\u001f\u007f]/u.test(decoded) ||
      /^(?:\/(?:az|en|ru))?\/(?:api|dashboard|_next|public|_vercel)(?:\/|$)/i.test(decoded) ||
      (!allowRoot && /^\/(?:az|en|ru)?$/i.test(path))) {
    throw new BadRequestException('Use a public page path');
  }
  return path;
}

@Controller('site-links')
export class SiteLinksController {
  constructor(private readonly prisma: PrismaService) {}

  private requireInternal(value: string | undefined) {
    const secret = process.env.ACADEMY_SITE_LINKS_SECRET;
    if (!secret || !value) throw new ForbiddenException();
    const expected = Buffer.from(secret);
    const received = Buffer.from(value);
    if (received.length !== expected.length || !timingSafeEqual(received, expected)) {
      throw new ForbiddenException();
    }
  }

  @Post('internal/missing')
  @HttpCode(204)
  async record(@Headers('x-site-links-secret') secret: string, @Body('path') input: unknown) {
    this.requireInternal(secret);
    const path = publicPath(input);
    const lastSeenAt = new Date();
    try {
      await this.prisma.siteLink.upsert({
        where: { path },
        create: { path, hits: 1, lastSeenAt },
        update: { hits: { increment: 1 }, lastSeenAt },
      });
    } catch (error) {
      if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== 'P2002') throw error;
      await this.prisma.siteLink.update({
        where: { path }, data: { hits: { increment: 1 }, lastSeenAt },
      });
    }
  }

  @Get('internal/redirects')
  async internalRedirects(@Headers('x-site-links-secret') secret: string) {
    this.requireInternal(secret);
    return this.prisma.siteLink.findMany({
      where: { target: { isSet: true, not: null } },
      select: { path: true, target: true },
    });
  }

  @Get()
  @UseGuards(JwtAuthGuard, RoleGuard)
  @Roles(Role.ADMIN)
  async list(
    @Query('page', new DefaultValuePipe(1), ParseIntPipe) page: number,
    @Query('kind') kind: string,
  ) {
    const where = kind === 'redirects'
      ? { target: { isSet: true, not: null } }
      : { dismissed: false, hits: { gt: 0 }, OR: [{ target: null }, { target: { isSet: false } }] };
    const limit = 30;
    const count = await this.prisma.siteLink.count({ where });
    const totalPages = Math.max(1, Math.ceil(count / limit));
    const currentPage = Math.min(Math.max(1, page), totalPages);
    const items = await this.prisma.siteLink.findMany({
      where, take: limit, skip: (currentPage - 1) * limit,
      orderBy: [{ lastSeenAt: 'desc' }, { path: 'asc' }],
    });
    return { items, page: currentPage, totalPages };
  }

  @Put('redirect')
  @UseGuards(JwtAuthGuard, RoleGuard)
  @Roles(Role.ADMIN)
  async saveRedirect(@Body('path') source: unknown, @Body('target') destination: unknown) {
    const path = publicPath(source);
    const target = publicPath(destination, true);
    const existing = await this.prisma.siteLink.findUnique({ where: { path } });
    if (!existing || (!existing.target && (existing.dismissed || existing.hits < 1))) {
      throw new BadRequestException('Choose a recorded 404 link');
    }
    const visited = new Set([path]);
    let next: string | null | undefined = target;
    while (next) {
      if (visited.has(next) || visited.size >= 20) {
        throw new BadRequestException('Redirect loop or chain is too long');
      }
      visited.add(next);
      next = (await this.prisma.siteLink.findUnique({
        where: { path: next }, select: { target: true },
      }))?.target;
    }
    return this.prisma.siteLink.update({ where: { path }, data: { target } });
  }

  @Delete('redirect')
  @HttpCode(204)
  @UseGuards(JwtAuthGuard, RoleGuard)
  @Roles(Role.ADMIN)
  async removeRedirect(@Query('path') input: string) {
    await this.prisma.siteLink.updateMany({
      where: { path: publicPath(input) }, data: { target: null },
    });
  }

  @Delete('missing')
  @HttpCode(204)
  @UseGuards(JwtAuthGuard, RoleGuard)
  @Roles(Role.ADMIN)
  async dismiss(@Query('path') input: string) {
    await this.prisma.siteLink.updateMany({
      where: { path: publicPath(input) }, data: { dismissed: true },
    });
  }
}
