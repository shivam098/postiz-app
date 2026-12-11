import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUrl,
  Max,
  Min,
} from 'class-validator';

export class ClippingDto {
  // a YouTube link, or the URL of a video of the media library, which a local
  // installation serves from a host without a TLD (localhost)
  @IsUrl({
    require_protocol: true,
    protocols: ['http', 'https'],
    require_tld: false,
  })
  url: string;

  // channels to create the draft posts for; without any, the clips only land in the media library
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  integrations?: string[];

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(10)
  clips?: number;

  // how the 16:9 picture lands on the vertical canvas: "blur" keeps all of it over a
  // blurred copy of itself, "crop" fills the canvas and cuts the sides
  @IsOptional()
  @IsIn(['crop', 'blur'])
  fit?: 'crop' | 'blur';
}
