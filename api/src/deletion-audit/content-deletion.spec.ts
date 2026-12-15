import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { PostType, Role } from '@prisma/client';
import { PostService } from '../post/post.service';
import { GlossaryService } from '../glossary/glossary.service';

const actorId = '000000000000000000000001';
const authorId = '000000000000000000000002';
const itemId = '000000000000000000000003';

function setup() {
  const title = { az: 'Test başlıq' };
  const tx = {
    post: {
      findUnique: jest.fn().mockResolvedValue({ authorId, title, postType: PostType.BLOG }),
      delete: jest.fn().mockResolvedValue({ id: itemId }),
    },
    glossary: {
      findUnique: jest.fn().mockResolvedValue({ authorId, term: title }),
      delete: jest.fn().mockResolvedValue({ id: itemId }),
    },
    user: {
      findUnique: jest.fn().mockImplementation(({ where }) =>
        Promise.resolve(where.id === actorId
          ? { name: 'Admin', role: Role.ADMIN }
          : { name: 'Müəllif', role: Role.AUTHOR }),
      ),
    },
    deletionAudit: { create: jest.fn().mockResolvedValue({}) },
  };
  const prisma = {
    $transaction: jest.fn((callback) => callback(tx)),
  } as any;
  return { title, tx, prisma, posts: new PostService(prisma), glossary: new GlossaryService(prisma) };
}

function expectAudit(tx: ReturnType<typeof setup>['tx'], title: object, type: string) {
  expect(tx.deletionAudit.create).toHaveBeenCalledTimes(1);
  expect(tx.deletionAudit.create).toHaveBeenCalledWith({
    data: {
      actorId, actorName: 'Admin', actorRole: Role.ADMIN,
      itemType: type, itemId, itemTitle: title,
      authorId, authorName: 'Müəllif',
    },
  });
}

describe('Content deletion audit', () => {
  it.each(Object.values(PostType))('records %s before deleting in the same transaction', async (type) => {
    const { title, tx, prisma, posts } = setup();
    tx.post.findUnique.mockResolvedValue({ authorId, title, postType: type });
    await expect(posts.remove(itemId, actorId, Role.ADMIN)).resolves.toEqual({ id: itemId });
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expectAudit(tx, title, type);
    expect(tx.post.delete).toHaveBeenCalledWith({ where: { id: itemId } });
    expect(tx.deletionAudit.create.mock.invocationCallOrder[0])
      .toBeLessThan(tx.post.delete.mock.invocationCallOrder[0]);
  });

  it('records glossary deletion', async () => {
    const { title, tx, glossary, prisma } = setup();
    await expect(glossary.remove(itemId, actorId, Role.ADMIN)).resolves.toEqual({ id: itemId });
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expectAudit(tx, title, 'GLOSSARY');
    expect(tx.glossary.delete).toHaveBeenCalledWith({ where: { id: itemId } });
    expect(tx.deletionAudit.create.mock.invocationCallOrder[0])
      .toBeLessThan(tx.glossary.delete.mock.invocationCallOrder[0]);
  });

  it('does not record or delete an unauthorized post or glossary term', async () => {
    const { tx, posts, glossary } = setup();
    await expect(posts.remove(itemId, actorId, Role.AUTHOR)).rejects.toBeInstanceOf(ForbiddenException);
    await expect(glossary.remove(itemId, actorId, Role.AUTHOR)).rejects.toBeInstanceOf(ForbiddenException);
    expect(tx.deletionAudit.create).not.toHaveBeenCalled();
    expect(tx.post.delete).not.toHaveBeenCalled();
    expect(tx.glossary.delete).not.toHaveBeenCalled();
  });

  it('does not log a missing post or glossary term', async () => {
    const { tx, posts, glossary } = setup();
    tx.post.findUnique.mockResolvedValue(null);
    tx.glossary.findUnique.mockResolvedValue(null);
    await expect(posts.remove(itemId, actorId, Role.ADMIN)).rejects.toBeInstanceOf(NotFoundException);
    await expect(glossary.remove(itemId, actorId, Role.ADMIN)).rejects.toBeInstanceOf(NotFoundException);
    expect(tx.deletionAudit.create).not.toHaveBeenCalled();
  });

  it('keeps glossary editing separate from deletion and audit logging', async () => {
    const { tx, prisma, glossary } = setup();
    prisma.glossary = {
      findUnique: jest.fn().mockResolvedValue({ authorId }),
      update: jest.fn().mockResolvedValue({ id: itemId, published: true }),
    };
    await expect(glossary.update(itemId, { published: true }, actorId, Role.ADMIN))
      .resolves.toMatchObject({ id: itemId, published: true });
    expect(prisma.glossary.update).toHaveBeenCalledTimes(1);
    expect(tx.deletionAudit.create).not.toHaveBeenCalled();
    expect(tx.glossary.delete).not.toHaveBeenCalled();
  });

  it('does not delete content when recording its audit fails', async () => {
    const { tx, posts, glossary } = setup();
    tx.deletionAudit.create.mockRejectedValue(new Error('audit unavailable'));
    await expect(posts.remove(itemId, actorId, Role.ADMIN)).rejects.toThrow();
    await expect(glossary.remove(itemId, actorId, Role.ADMIN)).rejects.toThrow();
    expect(tx.post.delete).not.toHaveBeenCalled();
    expect(tx.glossary.delete).not.toHaveBeenCalled();
  });
});
