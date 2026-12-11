import { readFile } from 'fs/promises';
import { resolve, sep } from 'path';
import { timer } from '@gitroom/helpers/utils/timer';
import { isSafePublicHttpsUrl } from '@gitroom/nestjs-libraries/dtos/webhooks/webhook.url.validator';
import { ssrfSafeDispatcher } from '@gitroom/nestjs-libraries/dtos/webhooks/ssrf.safe.dispatcher';

export type LocalStudioQuality = 'draft' | 'standard' | 'high';

type StudioJob = {
  status: 'queued' | 'running' | 'completed' | 'failed' | 'cancelled';
  outputs?: string[];
  error?: string | null;
};

type StudioCatalog = {
  video: { id: string; name: string; kind: string; ready: boolean }[];
  photo: {
    presets: {
      id: string;
      default_steps: number;
      default_guidance: number;
      default_negative_prompt?: string;
      supports_txt2img?: boolean;
    }[];
    readiness?: { presets?: Record<string, boolean> };
  };
  photo_status?: { online: boolean };
};

// [width, height, steps, seconds] of a landscape clip: the presets the
// studio's own page uses for each kind of video model
const VIDEO_PRESETS: Record<
  string,
  Record<LocalStudioQuality, [number, number, number, number]>
> = {
  h3: {
    draft: [1024, 576, 4, 5],
    standard: [1344, 768, 8, 5],
    high: [1344, 768, 20, 5],
  },
  'h3-mlx': {
    draft: [1024, 576, 8, 5],
    standard: [1344, 768, 15, 5],
    high: [1344, 768, 24, 5],
  },
  ltx: {
    draft: [512, 320, 8, 2],
    standard: [768, 448, 8, 3],
    high: [1024, 576, 8, 5],
  },
  default: {
    draft: [480, 320, 12, 2],
    standard: [720, 480, 24, 3],
    high: [832, 480, 40, 5],
  },
};

// A generation server on the user's own computer (LOCAL_STUDIO_URL). It runs
// one photo or video job at a time so its large models never compete for
// memory, and it is slow: a picture takes minutes, a video can take an hour
export class LocalStudioService {
  static enabled() {
    return !!process.env.LOCAL_STUDIO_URL?.trim();
  }

  private async request(path: string, init: RequestInit = {}) {
    const url = process.env.LOCAL_STUDIO_URL!.trim().replace(/\/+$/, '');
    let response: Response;
    try {
      response = await fetch(url + path, {
        ...init,
        signal: init.signal || AbortSignal.timeout(60000),
      });
    } catch (err) {
      throw new Error(
        `The local studio is not reachable at ${url}. Start it, then try again`
      );
    }

    if (!response.ok) {
      throw new Error(
        `Local studio ${response.status}: ${(await response.text()).slice(
          0,
          500
        )}`
      );
    }
    return response;
  }

  private async json<T>(path: string, body?: unknown): Promise<T> {
    const response = await this.request(
      path,
      body === undefined
        ? {}
        : {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body),
          }
    );
    return response.json();
  }

  async videoModels() {
    return (await this.json<StudioCatalog>('/api/catalog')).video
      .filter((p) => p.ready)
      .map((p) => ({ id: p.id, name: p.name }));
  }

  // Media is read where the app stored it: from disk for local storage, from
  // its public address for cloud storage
  private async readMedia(path: string) {
    const prefix = `${process.env.FRONTEND_URL}/uploads/`;
    if (process.env.UPLOAD_DIRECTORY && path.startsWith(prefix)) {
      const base = resolve(process.env.UPLOAD_DIRECTORY);
      const file = resolve(base, path.slice(prefix.length));
      if (!file.startsWith(base + sep)) {
        throw new Error('Unsafe file path');
      }
      return readFile(file);
    }

    if (!(await isSafePublicHttpsUrl(path))) {
      throw new Error('Unsafe URL');
    }
    const response = await fetch(path, {
      // @ts-ignore — undici option, not in lib.dom fetch types
      dispatcher: ssrfSafeDispatcher,
    });
    if (!response.ok) {
      throw new Error(`Could not read ${path}`);
    }
    return Buffer.from(await response.arrayBuffer());
  }

  private async upload(paths: string[]) {
    if (!paths.length) {
      return [];
    }

    const form = new FormData();
    for (const [index, path] of paths.entries()) {
      form.append(
        'files',
        new Blob([new Uint8Array(await this.readMedia(path))]),
        `image-${index + 1}`
      );
    }
    const { images } = await (
      await this.request('/api/upload', { method: 'POST', body: form })
    ).json();
    return (images as { filename: string }[]).map((p) => p.filename);
  }

  // Queues a job and waits for its first file; jobs queued before it run first
  private async run(body: Record<string, unknown>, maxWaitMs: number) {
    const { id } = await this.json<{ id: string }>('/api/generate', body);
    const deadline = Date.now() + maxWaitMs;
    while (true) {
      const job = await this.json<StudioJob>(
        `/api/jobs/${encodeURIComponent(id)}`
      );
      if (job.status === 'completed') {
        const output = job.outputs?.[0];
        if (!output) {
          throw new Error('The local studio finished without a file');
        }
        const file = await this.request(
          `/outputs/${output.split('/').map(encodeURIComponent).join('/')}`,
          { signal: AbortSignal.timeout(10 * 60000) }
        );
        return Buffer.from(await file.arrayBuffer());
      }

      if (job.status === 'failed' || job.status === 'cancelled') {
        throw new Error(job.error || `The local studio job was ${job.status}`);
      }

      if (Date.now() > deadline) {
        throw new Error(
          `The local studio is still working on job ${id}, its result stays in the studio`
        );
      }

      await timer(10000);
    }
  }

  // Returns the picture as base64, like the OpenAI image models do
  async generateImage(prompt: string, isVertical = false) {
    let { photo, photo_status } = await this.json<StudioCatalog>(
      '/api/catalog'
    );
    // the studio starts its video engine for a job but expects the photo
    // service to be running: start it the way its Services panel does
    if (!photo_status?.online) {
      await this.request('/api/services/photo/start', {
        method: 'POST',
        signal: AbortSignal.timeout(180000),
      });
      ({ photo } = await this.json<StudioCatalog>('/api/catalog'));
    }

    const ready = photo.presets.filter(
      (p) => p.supports_txt2img && photo.readiness?.presets?.[p.id]
    );
    const chosen = process.env.LOCAL_STUDIO_IMAGE_MODEL?.trim();
    // the fastest model unless one is chosen: a picture for a post should not
    // take half an hour
    const preset = chosen
      ? ready.find((p) => p.id === chosen)
      : [...ready].sort((a, b) => a.default_steps - b.default_steps)[0];
    if (!preset) {
      throw new Error(
        'The local studio has no photo model ready. Start its photo service, then try again'
      );
    }

    const image = await this.run(
      {
        task: 'photo',
        mode: 'text',
        model: preset.id,
        prompt,
        width: 1024,
        height: isVertical ? 1536 : 1024,
        steps: preset.default_steps,
        guidance: preset.default_guidance,
        negative_prompt: preset.default_negative_prompt || '',
      },
      2 * 3600000
    );
    return image.toString('base64');
  }

  // Returns the clip as a data URL, which uploadSimple stores like any file
  async generateVideo(params: {
    prompt: string;
    images: string[];
    model?: string;
    quality: LocalStudioQuality;
    vertical: boolean;
  }) {
    const images = await this.upload(params.images);
    const mode = !images.length
      ? 'text'
      : images.length === 1
      ? 'animate'
      : 'references';
    // the studio picks "auto" models itself; asking first gives the kind of
    // model, which decides the sizes it accepts
    const model =
      params.model && params.model !== 'auto'
        ? params.model
        : (
            await this.json<{ model: string }>('/api/resolve', {
              task: 'video',
              mode,
              prompt: params.prompt,
              images,
              model: 'auto',
            })
          ).model;
    const kind =
      (await this.json<StudioCatalog>('/api/catalog')).video.find(
        (p) => p.id === model
      )?.kind || '';
    const [width, height, steps, seconds] = (VIDEO_PRESETS[kind] ||
      VIDEO_PRESETS.default)[params.quality];

    const video = await this.run(
      {
        task: 'video',
        mode,
        model,
        prompt: params.prompt,
        images,
        quality: params.quality,
        width: params.vertical ? height : width,
        height: params.vertical ? width : height,
        steps,
        seconds,
        fps: kind === 'ltx' || kind.startsWith('h3') ? 24 : 16,
        guidance: kind === 'ltx' ? 1 : 5,
      },
      6 * 3600000
    );
    return `data:video/mp4;base64,${video.toString('base64')}`;
  }
}
