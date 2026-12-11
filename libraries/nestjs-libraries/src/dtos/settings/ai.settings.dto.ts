import {
  IsIn,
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

  // empty leaves it to the model
  @IsOptional()
  @IsIn(['', 'none', 'low', 'medium', 'high'])
  reasoningEffort?: string;

  // empty keeps the key already saved
  @IsOptional()
  @IsString()
  @MaxLength(4000)
  apiKey?: string;
}
