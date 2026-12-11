import { IsObject } from 'class-validator';

export class ChannelKeysDto {
  // environment variable name -> value, an empty value removes it
  @IsObject()
  values: Record<string, string>;
}
