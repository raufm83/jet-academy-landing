import { UnauthorizedException } from '@nestjs/common';
import { PostType, Prisma } from '@prisma/client';

export async function recordDeletion(
  tx: Prisma.TransactionClient,
  actorId: string | undefined,
  item: { type: PostType | 'GLOSSARY'; id: string; title: Prisma.InputJsonValue; authorId: string | null },
) {
  if (!actorId) throw new UnauthorizedException();

  const select = { name: true, role: true };
  const [actor, author] = await Promise.all([
    tx.user.findUnique({ where: { id: actorId }, select }),
    item.authorId
      ? tx.user.findUnique({ where: { id: item.authorId }, select })
      : null,
  ]);
  if (!actor) throw new UnauthorizedException();

  await tx.deletionAudit.create({
    data: {
      actorId,
      actorName: actor.name,
      actorRole: actor.role,
      itemType: item.type,
      itemId: item.id,
      itemTitle: item.title,
      authorId: item.authorId,
      authorName: author?.name,
    },
  });
}
