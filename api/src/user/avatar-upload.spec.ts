import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as sharp from 'sharp';
import { BadRequestException } from '@nestjs/common';
import { UserController } from './user.controller';
import { Role } from '@prisma/client';

jest.mock('bcrypt', () => ({ hash: jest.fn(), compare: jest.fn() }));

describe('Admin profile image upload', () => {
  let dir: string;
  const cwd = process.cwd();
  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'jet-avatar-test-'));
    process.chdir(dir);
  });
  afterEach(async () => {
    process.chdir(cwd);
    await rm(dir, { recursive: true, force: true });
  });

  it('converts a real uploaded PNG to 800x800 WebP and passes its persisted path to the user service', async () => {
    const update = jest.fn().mockResolvedValue({ id: 'author' });
    const controller = new UserController({ update } as any);
    const buffer = await sharp({ create: { width: 80, height: 40, channels: 3, background: '#0a0a0a' } })
      .png().toBuffer();
    const dto = { role: Role.AUTHOR, name: 'Author' };
    await controller.update('author', dto, { originalname: 'portrait.png', buffer } as Express.Multer.File);
    expect(update).toHaveBeenCalledWith('author', dto, expect.stringMatching(/^profile\/portrait-\d+\.webp$/));
    const avatarPath = update.mock.calls[0][2];
    const metadata = await sharp(join(dir, 'uploads-acad', avatarPath)).metadata();
    expect(metadata).toMatchObject({ format: 'webp', width: 800, height: 800 });
  });

  it('does not report success or update the user if the image is corrupt', async () => {
    const update = jest.fn();
    const controller = new UserController({ update } as any);
    await expect(controller.update('author', {}, { originalname: 'broken.png', buffer: Buffer.from('corrupt') } as Express.Multer.File))
      .rejects.toBeInstanceOf(BadRequestException);
    expect(update).not.toHaveBeenCalled();
  });
});
