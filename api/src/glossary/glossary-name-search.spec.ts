import { GlossaryService } from './glossary.service';

function setup() {
  const items = [
    { id: '1', term: { az: 'Şəbəkə', en: 'Network' }, definition: { az: 'Bağlantı' }, categoryId: 'category' },
    { id: '2', term: { az: 'Server', en: 'Server' }, definition: { az: 'Şəbəkə' }, tags: ['şəbəkə'], category: { name: { az: 'Şəbəkə' } }, categoryId: 'category' },
    { id: '3', term: { az: 'Router', en: 'Şəbəkə' }, definition: { az: 'Məlumat' }, categoryId: 'category' },
  ];
  const prisma = { glossary: { findMany: jest.fn().mockResolvedValue(items) } };
  return { service: new GlossaryService(prisma as any), prisma };
}

describe('Glossary name-only search', () => {
  it('filters before pagination and retains category/publication conditions', async () => {
    const { service, prisma } = setup();
    const result = await service.findAll(1, 1, false, '', undefined, '', ' şəbəkə ', 'category');
    expect(result.meta).toMatchObject({ total: 2, totalPages: 2, limit: 1 });
    expect(result.items).toHaveLength(1);
    expect(result.items[0].id).not.toBe('2');
    expect(prisma.glossary.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { published: true, categoryId: 'category' },
    }));
  });
  it('public search supports both term languages, not definition, tags or category', async () => {
    const { service } = setup();
    const result = await service.searchGlossary('ŞƏBƏKƏ', undefined, 1, 10);
    expect(result.items.map((item) => item.id).sort()).toEqual(['1', '3']);
  });
});
