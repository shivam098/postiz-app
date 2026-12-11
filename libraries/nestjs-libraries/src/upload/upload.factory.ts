import { CloudflareStorage } from './cloudflare.storage';
import { IUploadProvider } from './upload.interface';
import { LocalStorage } from './local.storage';
import { IMediaProcessor } from './media.processor.interface';
import { RunPodMediaProcessor } from './runpod.media.processor';
import {
  ClipJob,
  ClipResult,
  IngestJob,
  IngestResult,
  ITranscriber,
} from './clipping.processor.interface';
import { SlideshowJob, SlideshowResult } from './slideshow.processor.interface';
import { LocalTranscriber } from './local.transcriber';
import { DeepgramService } from '@gitroom/nestjs-libraries/deepgram/deepgram.service';

export class UploadFactory {
  static createStorage(): IUploadProvider {
    const storageProvider = process.env.STORAGE_PROVIDER || 'local';

    switch (storageProvider) {
      case 'local':
        return new LocalStorage(process.env.UPLOAD_DIRECTORY!);
      case 'cloudflare':
        return new CloudflareStorage(
          process.env.CLOUDFLARE_ACCOUNT_ID!,
          process.env.CLOUDFLARE_ACCESS_KEY!,
          process.env.CLOUDFLARE_SECRET_ACCESS_KEY!,
          process.env.CLOUDFLARE_REGION!,
          process.env.CLOUDFLARE_BUCKETNAME!,
          process.env.CLOUDFLARE_BUCKET_URL!
        );
      default:
        throw new Error(`Invalid storage type ${storageProvider}`);
    }
  }

  // Normalization needs presigned URLs, so it is only available on cloud storage
  static processorEnabled() {
    return (
      process.env.STORAGE_PROVIDER === 'cloudflare' &&
      !!process.env.RUNPOD_API_KEY &&
      !!process.env.RUNPOD_ENDPOINT_ID
    );
  }

  static createProcessor(): IMediaProcessor | null {
    if (!UploadFactory.processorEnabled()) {
      return null;
    }

    return new RunPodMediaProcessor(
      process.env.RUNPOD_API_KEY!,
      process.env.RUNPOD_ENDPOINT_ID!
    );
  }

  // Slideshows (the Image Text Slides video generator) run on the normalization
  // endpoint, so they need exactly what normalization needs
  static createSlideshowProcessor(): IMediaProcessor<
    SlideshowJob,
    SlideshowResult
  > | null {
    if (!UploadFactory.processorEnabled()) {
      return null;
    }

    return new RunPodMediaProcessor<SlideshowJob, SlideshowResult>(
      process.env.RUNPOD_API_KEY!,
      process.env.RUNPOD_ENDPOINT_ID!
    );
  }

  // Clipping hands the ingest and clip endpoints and the transcriber URLs they
  // open themselves: presigned URLs of cloud storage for the hosted media
  // service and Deepgram, or paths in the upload directory for the clipping
  // worker that shares it (var/docker/clipper)
  static clippingEnabled() {
    return (
      !!process.env.RUNPOD_API_KEY &&
      !!process.env.RUNPOD_INGEST_ENDPOINT_ID &&
      !!process.env.RUNPOD_CLIPPER_ENDPOINT_ID &&
      // the clips are picked by the model
      !!process.env.OPENAI_API_KEY &&
      (UploadFactory.cloudClippingEnabled() ||
        UploadFactory.localClippingEnabled())
    );
  }

  private static cloudClippingEnabled() {
    return (
      process.env.STORAGE_PROVIDER === 'cloudflare' &&
      !!process.env.DEEPGRAM_API_KEY
    );
  }

  // RUNPOD_API_URL sends the jobs to the worker instead of RunPod
  private static localClippingEnabled() {
    return (
      (process.env.STORAGE_PROVIDER || 'local') === 'local' &&
      !!process.env.UPLOAD_DIRECTORY &&
      !!process.env.RUNPOD_API_URL &&
      !!process.env.LOCAL_CLIPPER_URL
    );
  }

  // Only the hosted media service fetches videos from YouTube; the local
  // worker reads the files of the media library and nothing else
  static clippingFromLinksEnabled() {
    return (
      UploadFactory.clippingEnabled() && UploadFactory.cloudClippingEnabled()
    );
  }

  // Deepgram fetches the audio from cloud storage by itself. Local files can
  // only be opened by the clipping worker, so it transcribes them, even when
  // a Deepgram key is set
  static createTranscriber(): ITranscriber | null {
    if (!UploadFactory.clippingEnabled()) {
      return null;
    }

    return UploadFactory.cloudClippingEnabled()
      ? new DeepgramService()
      : new LocalTranscriber(
          process.env.LOCAL_CLIPPER_URL!,
          process.env.RUNPOD_API_KEY!,
          Number(process.env.LOCAL_CLIPPER_MAX_MINUTES) || undefined
        );
  }

  static createIngestProcessor(): IMediaProcessor<
    IngestJob,
    IngestResult
  > | null {
    if (!UploadFactory.clippingEnabled()) {
      return null;
    }

    return new RunPodMediaProcessor<IngestJob, IngestResult>(
      process.env.RUNPOD_API_KEY!,
      process.env.RUNPOD_INGEST_ENDPOINT_ID!
    );
  }

  static createClipProcessor(): IMediaProcessor<ClipJob, ClipResult> | null {
    if (!UploadFactory.clippingEnabled()) {
      return null;
    }

    return new RunPodMediaProcessor<ClipJob, ClipResult>(
      process.env.RUNPOD_API_KEY!,
      process.env.RUNPOD_CLIPPER_ENDPOINT_ID!
    );
  }
}
