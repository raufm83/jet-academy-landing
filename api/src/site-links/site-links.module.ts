import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { SiteLinksController } from './site-links.controller';

@Module({
  imports: [JwtModule.register({})],
  controllers: [SiteLinksController],
})
export class SiteLinksModule {}
