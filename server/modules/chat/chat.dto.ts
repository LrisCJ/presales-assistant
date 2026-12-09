import { Transform, Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

import {
  CHAT_CHANNELS,
  FEEDBACK_TYPES,
  type ChatImageInput,
  type ChatRequest,
  type FeedbackRequest,
} from '@shared/api.interface';

export class ChatImageDto implements ChatImageInput {
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  url!: string | null;

  @IsString()
  @Length(1, 4000)
  description!: string;
}

export class ChatRequestDto implements ChatRequest {
  @IsString()
  @Length(1, 1000)
  question!: string;

  @IsOptional()
  @IsString()
  @MaxLength(128)
  sessionId?: string;

  @IsOptional()
  @IsString()
  @IsIn(CHAT_CHANNELS)
  channel?: 'web' | 'lark_bot';

  @IsOptional()
  @IsString()
  @MaxLength(4000)
  historyText?: string;

  @IsOptional()
  @ValidateNested()
  @Type(() => ChatImageDto)
  image?: ChatImageDto;
}

export class QaHistoryQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  pageSize?: number;

  @IsOptional()
  @Transform(({ obj, key, value }) => (obj[key] === '' ? undefined : value))
  @IsString()
  @MaxLength(128)
  sessionId?: string;
}

export class FeedbackDto implements FeedbackRequest {
  @IsUUID()
  id!: string;

  @IsString()
  @IsIn(FEEDBACK_TYPES)
  feedback!: 'positive' | 'negative';
}
