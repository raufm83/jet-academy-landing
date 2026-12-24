import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { SiteLinksController } from './site-links.controller';

describe('Site links management', () => {
  const previous = process.env.ACADEMY_SITE_LINKS_SECRET;
  let db: any;
  let controller: SiteLinksController;
  beforeEach(() => {
    process.env.ACADEMY_SITE_LINKS_SECRET = 'test-only-secret';
    db = { siteLink: {
      upsert: jest.fn().mockResolvedValue({}), update: jest.fn().mockResolvedValue({}),
      updateMany: jest.fn().mockResolvedValue({}), findUnique: jest.fn().mockResolvedValue(null),
      count: jest.fn().mockResolvedValue(1), findMany: jest.fn().mockResolvedValue([]),
    } };
    controller = new SiteLinksController(db);
  });
  afterAll(() => {
    if (previous === undefined) delete process.env.ACADEMY_SITE_LINKS_SECRET;
    else process.env.ACADEMY_SITE_LINKS_SECRET = previous;
  });
  it('rejects unauthenticated internal logging', async () => {
    await expect(controller.record('wrong', '/az/missing')).rejects.toBeInstanceOf(ForbiddenException);
    expect(db.siteLink.upsert).not.toHaveBeenCalled();
  });
  it('upserts normalized public paths and increments the historical counter', async () => {
    await controller.record('test-only-secret', '/az/missing/');
    expect(db.siteLink.upsert).toHaveBeenCalledWith(expect.objectContaining({
      where: { path: '/az/missing' },
      create: expect.objectContaining({ hits: 1 }),
      update: expect.objectContaining({ hits: { increment: 1 } }),
    }));
  });
  it.each(['//outside.example', '/az/dashboard/users', '/api/users', '/az/foo?secret=abc', '/%2Foutside.example'])('rejects non-public paths: %s', async (path) => {
    await expect(controller.record('test-only-secret', path)).rejects.toBeInstanceOf(BadRequestException);
    expect(db.siteLink.upsert).not.toHaveBeenCalled();
  });
  it('allows redirect for a recorded missing page, not arbitrary pages', async () => {
    await expect(controller.saveRedirect('/az/missing', '/az/blog')).rejects.toBeInstanceOf(BadRequestException);
    db.siteLink.findUnique.mockResolvedValueOnce({ hits: 1, dismissed: false, target: null });
    await controller.saveRedirect('/az/missing', '/az/blog');
    expect(db.siteLink.update).toHaveBeenCalledWith({ where: { path: '/az/missing' }, data: { target: '/az/blog' } });
  });
  it('rejects redirect cycles and preserves the record when dismissed', async () => {
    db.siteLink.findUnique.mockResolvedValueOnce({ hits: 1, dismissed: false, target: null });
    await expect(controller.saveRedirect('/az/missing', '/az/missing')).rejects.toBeInstanceOf(BadRequestException);
    await controller.dismiss('/az/missing');
    expect(db.siteLink.updateMany).toHaveBeenCalledWith({ where: { path: '/az/missing' }, data: { dismissed: true } });
  });
  it('keeps redirect entries outside the unresolved log', async () => {
    await controller.list(1, 'missing');
    expect(db.siteLink.count).toHaveBeenCalledWith({ where: expect.objectContaining({ dismissed: false, hits: { gt: 0 }, OR: [{ target: null }, { target: { isSet: false } }] }) });
  });
});
