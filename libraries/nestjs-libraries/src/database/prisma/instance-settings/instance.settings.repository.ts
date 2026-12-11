import { PrismaRepository } from '@gitroom/nestjs-libraries/database/prisma/prisma.service';
import { Injectable } from '@nestjs/common';

@Injectable()
export class InstanceSettingsRepository {
  constructor(private _settings: PrismaRepository<'instanceSettings'>) {}

  list() {
    return this._settings.model.instanceSettings.findMany({
      select: { key: true, value: true },
    });
  }

  async save(settings: { key: string; value: string }[]) {
    for (const { key, value } of settings) {
      if (!value) {
        await this._settings.model.instanceSettings.deleteMany({
          where: { key },
        });
        continue;
      }

      await this._settings.model.instanceSettings.upsert({
        where: { key },
        update: { value },
        create: { key, value },
        select: { key: true },
      });
    }
  }
}
