import { BadRequestException } from '@nestjs/common';
import { Prisma, RequestStatus, Role } from '@prisma/client';

export type AdminListQuery = Record<string, unknown>;
type Match = Prisma.InputJsonObject;
type Sort = Record<string, 1 | -1>;
type Delegate = {
  aggregateRaw(args: {
    pipeline: Prisma.InputJsonObject[];
  }): PromiseLike<unknown>;
};
export type FilteredPage = { ids: string[]; total: number; page: number };

function value(query: AdminListQuery, key: string): string {
  const raw = query[key];
  if (raw === undefined || raw === '') return '';
  if (typeof raw !== 'string' || raw.length > 160) {
    throw new BadRequestException(`Invalid ${key}`);
  }
  return raw.trim();
}

// Mongo's Prisma JSON filters cannot search multilingual JSON strings by path.
// Match only fixed field paths; user input is always a bounded, escaped literal.
function text(
  query: AdminListQuery,
  key: string,
  fields: string[],
  split = false,
): Match[] {
  const input = value(query, key);
  if (!input) return [];
  const words = split ? input.split(/\s+/) : [input];
  return words.map((word) => ({
    $or: fields.map((field) => ({
      [field]: {
        // Azerbaijani dotted/dotless I does not always fold under Mongo's i flag.
        $regex: word
          .replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
          .replace(/[iIİı]/g, '[iIİı]'),
        $options: 'i',
      },
    })),
  }));
}

function choice(
  query: AdminListQuery,
  key: string,
  allowed: readonly string[],
): string {
  const selected = value(query, key);
  if (selected && !allowed.includes(selected))
    throw new BadRequestException(`Invalid ${key}`);
  return selected;
}

function exact(
  query: AdminListQuery,
  key: string,
  field: string,
  allowed: readonly string[],
): Match[] {
  const selected = choice(query, key, allowed);
  return selected ? [{ [field]: selected }] : [];
}

function bool(query: AdminListQuery, key: string, field: string): Match[] {
  const selected = choice(query, key, ['true', 'false']);
  return selected ? [{ [field]: selected === 'true' }] : [];
}

function id(query: AdminListQuery, key: string, field: string): Match[] {
  const selected = value(query, key);
  if (!selected) return [];
  if (!/^[a-f0-9]{24}$/i.test(selected))
    throw new BadRequestException(`Invalid ${key}`);
  return [{ [field]: { $oid: selected } }];
}

const langs = (field: string) => [
  field,
  `${field}.az`,
  `${field}.ru`,
  `${field}.en`,
];

export const adminFilters = {
  requests: (q: AdminListQuery) => [
    ...text(q, 'filterName', ['name', 'surname'], true),
    ...exact(q, 'filterIntent', 'additionalInfo.kind', ['course', 'advice']),
    ...exact(q, 'filterStatus', 'status', Object.values(RequestStatus)),
  ],
  audit: (q: AdminListQuery) => [
    ...text(q, 'filterName', ['actorName'], true),
    ...exact(q, 'filterRole', 'actorRole', Object.values(Role)),
  ],
  users: (q: AdminListQuery) => [
    ...text(q, 'filterName', ['name'], true),
    ...exact(q, 'filterRole', 'role', Object.values(Role)),
  ],
  team: (q: AdminListQuery) => [
    ...text(
      q,
      'filterName',
      [...langs('name'), ...langs('surname'), ...langs('fullName')],
      true,
    ),
    ...text(q, 'filterBio', langs('bio')),
  ],
  projects: (q: AdminListQuery) => [
    ...text(q, 'filterTitle', langs('title')),
    ...id(q, 'filterCategoryId', 'categoryId'),
  ],

  courses: (q: AdminListQuery) => [
    ...text(q, 'filterTitle', langs('title')),
    ...text(q, 'filterDescription', langs('description')),
    ...bool(q, 'filterStatus', 'published'),
  ],
};

// Apply both count and page to the same match, inside MongoDB. Only current-page
// IDs are returned; existing Prisma selects/includes still control the response.
export async function filteredPage(
  delegate: Delegate,
  clauses: Match[],
  sort: Sort,
  page: number,
  limit: number,
  base: Match[] = [],
  clampPage = false,
): Promise<FilteredPage | null> {
  if (!clauses.length) return null;
  page = Number(page);
  limit = Number(limit);
  if (
    !Number.isSafeInteger(page) ||
    page < 1 ||
    !Number.isSafeInteger(limit) ||
    limit < 1 ||
    limit > 3000 ||
    !Number.isSafeInteger((page - 1) * limit)
  ) {
    throw new BadRequestException('Invalid pagination');
  }
  const run = async (currentPage: number) => {
    const result = (await delegate.aggregateRaw({
      pipeline: [
        { $match: { $and: [...base, ...clauses] } },
        {
          $project: {
            _id: 1,
            ...Object.fromEntries(Object.keys(sort).map((key) => [key, 1])),
          },
        },
        {
          $facet: {
            count: [{ $count: 'total' }],
            rows: [
              { $sort: { ...sort, _id: -1 } },
              { $skip: (currentPage - 1) * limit },
              { $limit: limit },
              { $project: { _id: 0, id: { $toString: '$_id' } } },
            ],
          },
        },
      ],
    })) as Array<{
      count: Array<{ total: number }>;
      rows: Array<{ id: string }>;
    }>;
    if (
      !Array.isArray(result) ||
      !result[0] ||
      !Array.isArray(result[0].rows) ||
      !Array.isArray(result[0].count)
    ) {
      throw new Error('Invalid filtered list response');
    }
    const total = result[0].count[0]?.total ?? 0;
    return {
      total,
      ids: result[0].rows.map((row) => row.id),
      page: currentPage,
    };
  };
  const result = await run(page);
  const lastPage = Math.max(1, Math.ceil(result.total / limit));
  return clampPage && page > lastPage ? run(lastPage) : result;
}

export function orderedRows<T extends { id: string }>(
  rows: T[],
  filtered: FilteredPage | null,
): T[] {
  if (!filtered) return rows;
  const byId = new Map(rows.map((row) => [row.id, row]));
  return filtered.ids.flatMap((id) => {
    const row = byId.get(id);
    return row ? [row] : [];
  });
}

// Preserve pre-existing public selectors when admin filters are also supplied.
export function mongoObjectId(field: string, selected?: string): Match[] {
  if (!selected) return [];
  if (!/^[a-f0-9]{24}$/i.test(selected))
    throw new BadRequestException(`Invalid ${field}`);
  return [{ [field]: { $oid: selected } }];
}
