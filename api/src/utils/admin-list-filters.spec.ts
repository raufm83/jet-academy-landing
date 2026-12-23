import { BadRequestException } from '@nestjs/common';
import { adminFilters, filteredPage, orderedRows } from './admin-list-filters';

const categoryId = '507f1f77bcf86cd799439011';
const courseId = '507f1f77bcf86cd799439012';

describe('Admin list filters', () => {
  it('escapes regex operators and supports full name tokens', () => {
    expect(adminFilters.requests({ filterName: 'A.* Məmmədov' })).toEqual([
      {
        $or: [
          { name: { $regex: 'A\\.\\*', $options: 'i' } },
          { surname: { $regex: 'A\\.\\*', $options: 'i' } },
        ],
      },
      {
        $or: [
          { name: { $regex: 'Məmmədov', $options: 'i' } },
          { surname: { $regex: 'Məmmədov', $options: 'i' } },
        ],
      },
    ]);
  });
  it('supports dotted and dotless Azerbaijani I in name searches', () => {
    expect(adminFilters.users({ filterName: 'ilkin' })).toEqual([
      { $or: [{ name: { $regex: '[iIİı]lk[iIİı]n', $options: 'i' } }] },
    ]);
  });
  it('restricts role and request status to actual schema enums', () => {
    expect(adminFilters.audit({ filterRole: 'ADMIN' })).toEqual([
      { actorRole: 'ADMIN' },
    ]);
    expect(adminFilters.users({ filterRole: 'STAFF' })).toEqual([
      { role: 'STAFF' },
    ]);
    expect(adminFilters.requests({ filterStatus: 'VIEWED' })).toEqual([
      { status: 'VIEWED' },
    ]);
    expect(() => adminFilters.audit({ filterRole: 'UNKNOWN' })).toThrow(
      BadRequestException,
    );
    expect(() => adminFilters.requests({ filterStatus: ['VIEWED'] })).toThrow(
      BadRequestException,
    );
  });
  it('searches multilingual title and bio and validates the selected category ID', () => {
    expect(adminFilters.team({ filterBio: 'Node.js' })).toEqual([
      {
        $or: ['bio', 'bio.az', 'bio.ru', 'bio.en'].map((key) => ({
          [key]: { $regex: 'Node\\.js', $options: 'i' },
        })),
      },
    ]);
    const clauses = adminFilters.projects({
      filterTitle: 'React',
      filterCategoryId: categoryId,
    });
    expect(clauses).toHaveLength(2);
    expect(clauses[1]).toEqual({ categoryId: { $oid: categoryId } });
    expect(() =>
      adminFilters.projects({ filterCategoryId: 'invalid' }),
    ).toThrow(BadRequestException);
    expect(adminFilters.courses({ filterStatus: 'false' })).toEqual([
      { published: false },
    ]);
    expect(() =>
      adminFilters.courses({ filterTitle: 'x'.repeat(161) }),
    ).toThrow(BadRequestException);
  });
  it('matches the actual request intent and supports multilingual course description', () => {
    expect(adminFilters.requests({ filterIntent: 'course' })).toEqual([
      { 'additionalInfo.kind': 'course' },
    ]);
    expect(adminFilters.requests({ filterIntent: 'advice' })).toEqual([
      { 'additionalInfo.kind': 'advice' },
    ]);
    expect(() => adminFilters.requests({ filterIntent: 'other' })).toThrow(
      BadRequestException,
    );
    expect(adminFilters.courses({ filterDescription: 'Javascript' })).toEqual([
      {
        $or: [
          'description',
          'description.az',
          'description.ru',
          'description.en',
        ].map((key) => ({
          [key]: { $regex: 'Javascr[iIİı]pt', $options: 'i' },
        })),
      },
    ]);
  });
  it('does not change the original query when filters are empty', async () => {
    const delegate = { aggregateRaw: jest.fn() };
    expect(
      await filteredPage(
        delegate,
        adminFilters.requests({ filterName: '  ' }),
        { createdAt: -1 },
        1,
        5,
      ),
    ).toBeNull();
    expect(delegate.aggregateRaw).not.toHaveBeenCalled();
  });
  it('counts across all records and paginates inside the same database filter, preserving public constraints', async () => {
    const delegate = {
      aggregateRaw: jest.fn().mockResolvedValue([
        {
          count: [{ total: 13 }],
          rows: [{ id: categoryId }, { id: courseId }],
        },
      ]),
    };
    const match = adminFilters.courses({
      filterTitle: 'React',
      filterStatus: 'true',
    });
    const filtered = await filteredPage(
      delegate,
      match,
      { order: -1, createdAt: -1 },
      3,
      5,
      [{ published: true }],
    );
    expect(filtered).toEqual({
      ids: [categoryId, courseId],
      total: 13,
      page: 3,
    });
    const pipeline = delegate.aggregateRaw.mock.calls[0][0].pipeline;
    expect(pipeline[0]).toEqual({
      $match: { $and: [{ published: true }, ...match] },
    });
    expect(pipeline[2].$facet.count).toEqual([{ $count: 'total' }]);
    expect(pipeline[2].$facet.rows.slice(0, 3)).toEqual([
      { $sort: { order: -1, createdAt: -1, _id: -1 } },
      { $skip: 10 },
      { $limit: 5 },
    ]);
    expect(
      orderedRows([{ id: courseId }, { id: categoryId }], filtered),
    ).toEqual([{ id: categoryId }, { id: courseId }]);
    await expect(
      filteredPage(delegate, match, { order: -1 }, -1, 5),
    ).rejects.toThrow(BadRequestException);
  });
  it('clamps an audit page after filtering removes all later pages', async () => {
    const delegate = {
      aggregateRaw: jest
        .fn()
        .mockResolvedValueOnce([{ count: [{ total: 2 }], rows: [] }])
        .mockResolvedValueOnce([
          {
            count: [{ total: 2 }],
            rows: [{ id: categoryId }, { id: courseId }],
          },
        ]),
    };
    expect(
      await filteredPage(
        delegate,
        adminFilters.audit({ filterRole: 'ADMIN' }),
        { deletedAt: -1 },
        3,
        20,
        [],
        true,
      ),
    ).toEqual({ ids: [categoryId, courseId], total: 2, page: 1 });
    expect(delegate.aggregateRaw).toHaveBeenCalledTimes(2);
  });
});
