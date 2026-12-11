import { Global, Module } from '@nestjs/common';
import { ImagesSlides } from '@gitroom/nestjs-libraries/videos/images-slides/images.slides';
import { VideoManager } from '@gitroom/nestjs-libraries/videos/video.manager';
import { Seedance } from '@gitroom/nestjs-libraries/videos/seedance/seedance';
import { LocalStudio } from '@gitroom/nestjs-libraries/videos/local-studio/local.studio';

@Global()
@Module({
  providers: [ImagesSlides, Seedance, LocalStudio, VideoManager],
  get exports() {
    return this.providers;
  },
})
export class VideoModule {}
