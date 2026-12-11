import {
  ExposeVideoFunction,
  URL,
  Video,
  VideoAbstract,
} from '@gitroom/nestjs-libraries/videos/video.interface';
import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsOptional,
  IsString,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import {
  LocalStudioQuality,
  LocalStudioService,
} from '@gitroom/nestjs-libraries/openai/local.studio.service';

class Image {
  @IsString()
  id: string;

  @IsString()
  path: string;
}

class LocalStudioParams {
  @IsString()
  @MinLength(5)
  prompt: string;

  // one image is animated, several are used as references
  @Type(() => Image)
  @ValidateNested({ each: true })
  @IsArray()
  @ArrayMaxSize(4)
  @IsOptional()
  images?: Image[];

  @IsIn(['draft', 'standard', 'high'])
  @IsOptional()
  quality?: LocalStudioQuality;

  @IsString()
  @IsOptional()
  model?: string;
}

@Video({
  identifier: 'local-studio',
  title: 'Local studio (free, on your computer)',
  description:
    'Generate a video with the models installed on your own computer. It is free but slow, from 20 minutes to several hours, so it runs in the background and the video appears in your media library when it is ready.',
  placement: 'text-to-image',
  dto: LocalStudioParams,
  tools: [{ functionName: 'models', output: 'model id' }],
  trial: true,
  background: true,
  available: LocalStudioService.enabled(),
})
export class LocalStudio extends VideoAbstract<LocalStudioParams> {
  override dto = LocalStudioParams;
  private _studio = new LocalStudioService();

  async process(
    output: 'vertical' | 'horizontal',
    customParams: LocalStudioParams
  ): Promise<URL> {
    return this._studio.generateVideo({
      prompt: customParams.prompt,
      images: (customParams.images || []).map((p) => p.path),
      model: customParams.model,
      quality: customParams.quality || 'standard',
      vertical: output === 'vertical',
    });
  }

  // the video models installed in the studio; called without an instance
  @ExposeVideoFunction()
  async models() {
    return new LocalStudioService().videoModels();
  }
}
