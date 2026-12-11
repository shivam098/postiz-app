import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { InstanceSettingsRepository } from '@gitroom/nestjs-libraries/database/prisma/instance-settings/instance.settings.repository';
import { EncryptionService } from '@gitroom/nestjs-libraries/services/encryption.service';
import { AiSettingsDto } from '@gitroom/nestjs-libraries/dtos/settings/ai.settings.dto';
import {
  aiSettings,
  openaiClient,
} from '@gitroom/nestjs-libraries/openai/ai.settings';

// Variables set in the real environment, before anything saved in the app is
// loaded: they always win, so the app can't change what the server was
// started with
const fromEnvironment = new Set(
  Object.keys(process.env).filter((key) => !!process.env[key])
);

export const isFromEnvironment = (key: string) => fromEnvironment.has(key);

// Settings of the whole installation saved from the app, loaded into the
// environment of every service. The code reads them from process.env like
// any other variable, so a saved key works without a restart
@Injectable()
export class InstanceSettingsService implements OnModuleInit, OnModuleDestroy {
  private _applied = new Set<string>();
  private _timer?: NodeJS.Timeout;

  constructor(
    private _repository: InstanceSettingsRepository,
    private _encryption: EncryptionService
  ) {}

  async onModuleInit() {
    await this.apply();
    // a setting saved by another service (the API saves, the workers post)
    // reaches this one within half a minute
    this._timer = setInterval(() => this.apply().catch(() => {}), 30000);
    this._timer.unref();
  }

  onModuleDestroy() {
    clearInterval(this._timer);
  }

  async apply() {
    const saved = new Map<string, string>();
    for (const { key, value } of await this._repository.list()) {
      if (!isFromEnvironment(key)) {
        saved.set(key, await this._encryption.decrypt(value));
      }
    }

    // a setting removed by another service is removed here too
    for (const key of this._applied) {
      if (!saved.has(key)) {
        delete process.env[key];
      }
    }

    for (const [key, value] of saved) {
      process.env[key] = value;
    }
    this._applied = new Set(saved.keys());
  }

  // An empty value removes the setting. Variables from the real environment
  // are left as they are
  async save(values: Record<string, string>) {
    const settings = await Promise.all(
      Object.entries(values)
        .filter(([key]) => !isFromEnvironment(key))
        .map(async ([key, value]) => ({
          key,
          value: value.trim()
            ? await this._encryption.encrypt(value.trim())
            : '',
        }))
    );

    await this._repository.save(settings);
    await this.apply();
  }

  // The AI provider the app writes with. The key is never sent back, only
  // whether one is set
  getAiProvider() {
    return {
      baseURL: process.env.OPENAI_BASE_URL || '',
      model: process.env.OPENAI_MODEL || '',
      reasoningEffort: process.env.OPENAI_REASONING_EFFORT || '',
      keySet: !!process.env.OPENAI_API_KEY,
      locked: AI_KEYS.filter(isFromEnvironment),
    };
  }

  // An empty key keeps the one already saved
  saveAiProvider(body: AiSettingsDto) {
    return this.save({
      OPENAI_BASE_URL: body.baseURL || '',
      OPENAI_MODEL: body.model || '',
      OPENAI_REASONING_EFFORT: body.reasoningEffort || '',
      ...(body.apiKey ? { OPENAI_API_KEY: body.apiKey } : {}),
    });
  }

  // One short question to the provider, so the user knows it answers before
  // relying on it. A local model can take a minute to load the first time
  async testAiProvider() {
    try {
      const answer = await openaiClient().chat.completions.create(
        {
          model: aiSettings().model,
          messages: [{ role: 'user', content: 'Reply with one word: ready' }],
        },
        { timeout: 180000, maxRetries: 0 }
      );
      return { ok: true, reply: answer.choices[0]?.message?.content || '' };
    } catch (err) {
      return { ok: false, error: (err as Error).message };
    }
  }

  // The models the provider offers, to pick one instead of typing its name.
  // GitHub Models lists them in its catalog, the others answer /models
  async listAiModels() {
    try {
      const { baseURL, apiKey } = aiSettings();
      if (baseURL && new URL(baseURL).hostname === 'models.github.ai') {
        const response = await fetch(
          'https://models.github.ai/catalog/models',
          {
            headers: {
              Authorization: `Bearer ${apiKey}`,
              Accept: 'application/vnd.github+json',
            },
            signal: AbortSignal.timeout(30000),
          }
        );
        if (!response.ok) {
          throw new Error(`GitHub Models answered ${response.status}`);
        }
        const catalog: { id: string }[] = await response.json();
        return { models: catalog.map((p) => p.id).sort() };
      }

      const list = await openaiClient().models.list({
        timeout: 30000,
        maxRetries: 0,
      });
      return { models: list.data.map((p) => p.id).sort() };
    } catch (err) {
      return { models: [] as string[], error: (err as Error).message };
    }
  }
}

const AI_KEYS = [
  'OPENAI_BASE_URL',
  'OPENAI_API_KEY',
  'OPENAI_MODEL',
  'OPENAI_REASONING_EFFORT',
];
