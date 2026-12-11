import {
  IsOptional,
  IsString,
  IsUrl,
  MaxLength,
  ValidateIf,
} from 'class-validator';

export class AiSettingsDto {
  // empty for OpenAI itself
  @ValidateIf((o) => !!o.baseURL)
  @IsUrl({ require_tld: false, require_protocol: true })
  baseURL?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  model?: string;

  // empty keeps the key already saved
  @IsOptional()
  @IsString()
  @MaxLength(4000)
  apiKey?: string;
}
