import { BadRequestException, ValidationPipe } from '@nestjs/common';
import { Role, PostType } from '@prisma/client';
import { PostController } from '../post/post.controller';
import { CourseController } from '../course/course.controller';
import { AuthService } from './auth.service';
import { UpdateMeDto } from './dto/update-me.dto';
import { UserService } from '../user/user.service';
import { GlossaryController } from '../glossary/glossary.controller';
import { GlossaryService } from '../glossary/glossary.service';
import { POST_EDITORS, GLOSSARY_EDITORS, COURSE_EDITORS, mayReadDrafts } from '../utils/content-access';

jest.mock('bcrypt', () => ({ hash: jest.fn(async () => 'hashed'), compare: jest.fn() }));

const id = '000000000000000000000001';

describe('Account profile and access control', () => {
  it('admin can persist uploaded avatar even if no author metadata is changed', async () => {
    const db = { user: {
      findUnique: jest.fn().mockResolvedValue({ name: 'Author', role: Role.AUTHOR, profile: null }),
      update: jest.fn().mockResolvedValue({ id, profile: { avatarUrl: 'profile/new.webp' } }),
    }};
    const service = new UserService(db as any);
    await expect(service.update(id, {}, 'profile/new.webp')).resolves.toMatchObject({ profile: { avatarUrl: 'profile/new.webp' } });
    expect(db.user.update).toHaveBeenCalledWith(expect.objectContaining({
      where: { id }, data: { profile: { upsert: { create: { avatarUrl: 'profile/new.webp' }, update: { avatarUrl: 'profile/new.webp' } } } },
    }));
  });
  it('admin preserves existing profile if no replacement avatar is supplied', async () => {
    const db = { user: {
      findUnique: jest.fn().mockResolvedValue({ name: 'Author', role: Role.AUTHOR, profile: { avatarUrl: 'profile/old.webp' } }),
      update: jest.fn().mockResolvedValue({}),
    }};
    await new UserService(db as any).update(id, { name: 'Author' });
    expect(db.user.update).toHaveBeenCalledWith(expect.objectContaining({ data: { name: 'Author' } }));
  });
  it('self-service update cannot change role or ID, even if DTO validation is bypassed', async () => {
    const db = { user: {
      findUnique: jest.fn().mockResolvedValue({ name: 'User', role: Role.USER }),
      update: jest.fn().mockResolvedValue({}),
    }};
    await new AuthService(db as any, {} as any).updateMe(id, { name: 'New name', role: Role.ADMIN, id: 'other' } as any);
    expect(db.user.update).toHaveBeenCalledWith(expect.objectContaining({
      where: { id }, data: { name: 'New name' },
    }));
  });
  it('rejects unrecognized profile body fields at the API boundary', async () => {
    const pipe = new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true });
    await expect(pipe.transform({ role: Role.ADMIN }, { type: 'body', metatype: UpdateMeDto })).rejects.toBeInstanceOf(BadRequestException);
  });
  it.each([[POST_EDITORS], [GLOSSARY_EDITORS], [COURSE_EDITORS]])('draft permissions require authorized role and explicit true', (roles) => {
    expect(mayReadDrafts(true, undefined, roles)).toBe(false);
    expect(mayReadDrafts('true', Role.USER, roles)).toBe(false);
    expect(mayReadDrafts('false', Role.ADMIN, roles)).toBe(false);
    expect(mayReadDrafts('true', Role.ADMIN, roles)).toBe(true);
  });
  it('public post and course lists cannot include unpublished entries', async () => {
    const findAll = jest.fn();
    const posts = new PostController({ findAll } as any, {} as any);
    await posts.findAll(1, 10, true, PostType.BLOG, true, null);
    expect(findAll).toHaveBeenLastCalledWith(1, 10, false, PostType.BLOG, true, null, undefined, undefined, undefined, undefined, undefined);
    await posts.findAll(1, 10, true, PostType.BLOG, true, null, 'different-author', undefined, undefined, undefined, { user: { id, role: Role.AUTHOR } });
    expect(findAll).toHaveBeenLastCalledWith(1, 10, true, PostType.BLOG, true, null, id, Role.AUTHOR, undefined, undefined, undefined);

    const courses = new CourseController({ findAll } as any);
    courses.findAll(1, 10, true);
    expect(findAll).toHaveBeenLastCalledWith(1, 10, false, undefined, {});
    courses.findAll(1, 10, true, 'desc', { user: { role: Role.ADMIN } });
    expect(findAll).toHaveBeenLastCalledWith(1, 10, true, 'desc', {});
  });
  it('public glossary search cannot request drafts; author can only see own drafts', async () => {
    const searchGlossary = jest.fn();
    const controller = new GlossaryController({ searchGlossary } as any);
    controller.search('abc', undefined, 1, 10, undefined, true);
    expect(searchGlossary).toHaveBeenLastCalledWith('abc', undefined, 1, 10, undefined, false, [], undefined);
    controller.search('abc', undefined, 1, 10, undefined, true, { user: { id, role: Role.AUTHOR } });
    expect(searchGlossary).toHaveBeenLastCalledWith('abc', undefined, 1, 10, undefined, true, [], id);
    const db = { glossary: { findMany: jest.fn().mockResolvedValue([]) } };
    await new GlossaryService(db as any).searchGlossary('abc', undefined, 1, 10, undefined, true, [], id);
    expect(db.glossary.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { OR: [{ published: true }, { authorId: id }] } }));
  });
});
