import { adminFilters, AdminListQuery, filteredPage, orderedRows } from 'src/utils/admin-list-filters';
import { Injectable } from '@nestjs/common';
import { PrismaService } from 'src/prisma.service';
import { CreateRequestDto } from './dto/create-request.dto';
import { Prisma, RequestStatus } from '@prisma/client';

const objectIdPattern = /^[a-f0-9]{24}$/i;

function jsonObject(value: Prisma.JsonValue | undefined) {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value
    : undefined;
}

function displayTitle(value: Prisma.JsonValue | undefined) {
  if (typeof value !== 'string') return undefined;
  const title = value.trim();
  return title && !objectIdPattern.test(title) ? title : undefined;
}

function unresolvedCourseId(value: Prisma.JsonValue | undefined) {
  const info = jsonObject(value);
  const id = info?.courseId;
  if (info?.kind === 'course' && !displayTitle(info.courseTitle) &&
      typeof id === 'string' && objectIdPattern.test(id)) {
    return id.toLowerCase();
  }
  return undefined;
}

@Injectable()
export class RequestService {
  constructor(private prisma: PrismaService) {}

  private async resolveCourseTitles<T extends { additionalInfo: Prisma.JsonValue }>(
    requests: T[],
  ): Promise<T[]> {
    const ids = [...new Set(requests.map(({ additionalInfo }) =>
      unresolvedCourseId(additionalInfo),
    ).filter((id): id is string => id !== undefined))];

    if (!ids.length) return requests;

    const courses = await this.prisma.course.findMany({
      where: { id: { in: ids } },
      select: { id: true, title: true },
    });
    const titles = new Map(courses.map(({ id, title }) => {
      const labels = jsonObject(title);
      return [id, displayTitle(labels?.az) ?? displayTitle(labels?.en) ?? displayTitle(title)];
    }));

    return requests.map((request) => {
      const id = unresolvedCourseId(request.additionalInfo);
      const courseTitle = id && titles.get(id);
      if (!courseTitle) return request;
      return {
        ...request,
        additionalInfo: { ...jsonObject(request.additionalInfo), courseTitle },
      };
    });
  }

  async createRequest(
    createRequestDto: Omit<
      CreateRequestDto,
      'captchaA' | 'captchaB' | 'captchaAnswer'
    >,
  ) {
    const [request] = await this.resolveCourseTitles([
      { additionalInfo: createRequestDto.additionalInfo || {} },
    ]);

    return this.prisma.request.create({
      data: {
        name: createRequestDto.name,
        surname: createRequestDto.surname,
        number: createRequestDto.number,
        childAge: createRequestDto.childAge,
        childLanguage: createRequestDto.childLanguage,
        status: RequestStatus.PENDING,
        additionalInfo: request.additionalInfo,
      },
    });
  }

  async findAll(page = 1, limit = 10, filters: AdminListQuery = {}) {
    const clauses = adminFilters.requests(filters);
    const filtered = await filteredPage(this.prisma.request, clauses, { createdAt: -1 }, page, limit, []);
    try {
      const skip = (page - 1) * limit;

      const [total, items] = await Promise.all([
        filtered ? Promise.resolve(filtered.total) : this.prisma.request.count(),
        this.prisma.request.findMany({
          ...(filtered ? { where: { id: { in: filtered.ids } } } : {}),
          skip: filtered ? 0 : skip,
          take: +limit,
          orderBy: {
            createdAt: 'desc',
          },
        }),
      ]);

      return {
        items: await this.resolveCourseTitles(orderedRows(items, filtered)),
        meta: {
          total,
          page,
          limit,
          totalPages: Math.ceil(total / limit),
        },
      };
    } catch (error) {
      if (filtered) throw error;
      if (error instanceof Prisma.PrismaClientKnownRequestError) {
        console.error('Database query failed:', error);
      }
      return {
        items: [],
        meta: {
          total: 0,
          page,
          limit,
          totalPages: 0,
        },
      };
    }
  }

  async findOne(id: string) {
    const request = await this.prisma.request.findUnique({
      where: { id },
      select: {
        id: true,
        name: true,
        surname: true,
        number: true,
        childAge: true,
        childLanguage: true,
        status: true,
        createdAt: true,
        viewedBy: true,
        viewedAt: true,
        additionalInfo: true,
      },
    });
    if (!request) return request;
    const [resolved] = await this.resolveCourseTitles([request]);
    return resolved;
  }

  async markAsViewed(id: string, userName: string) {
    return this.prisma.request.update({
      where: { id },
      data: {
        viewedBy: userName,
        status: RequestStatus.VIEWED,
        viewedAt: new Date(),
      },
    });
  }

  async remove(id: string) {
    return this.prisma.request.delete({
      where: { id },
    });
  }
}
