import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { NeedLogin } from '@lark-apaas/fullstack-nestjs-core';
import { Transform, Type, type TransformFnParams } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import type { Request } from 'express';

import type {
  CreateGoldenQaCaseRequest,
  GoldenQaCase,
  GoldenQaCaseListResult,
  GoldenQaCaseQuery,
  GoldenQaRunHistoryListResult,
  GoldenQaRunResult,
  UpdateGoldenQaCaseRequest,
} from '@shared/api.interface';
import { GOLDEN_QA_CATEGORIES } from '@shared/api.interface';
import { EvalService } from './eval.service';

class GoldenQaCaseListQueryDto implements GoldenQaCaseQuery {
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
  @Transform(({ obj, key }: TransformFnParams) => {
    const raw: unknown = obj[key];
    if (raw === 'true' || raw === true) return true;
    if (raw === 'false' || raw === false) return false;
    return undefined;
  })
  @IsBoolean()
  enabled?: boolean;
}

class GoldenQaRunHistoryQueryDto {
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
}

class CreateGoldenQaCaseDto implements CreateGoldenQaCaseRequest {
  @IsString()
  @IsNotEmpty()
  @MaxLength(2000)
  question!: string;

  @IsString()
  @IsIn(GOLDEN_QA_CATEGORIES)
  category!: 'spec' | 'theory' | 'compatibility';

  @IsOptional()
  @IsString()
  @MaxLength(200)
  expectedMaterialKeyword?: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  expectedKeywords?: string[];

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  acceptance?: string;

  @IsOptional()
  @IsBoolean()
  enabled?: boolean;
}

class UpdateGoldenQaCaseDto implements UpdateGoldenQaCaseRequest {
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(2000)
  question?: string;

  @IsOptional()
  @IsString()
  @IsIn(GOLDEN_QA_CATEGORIES)
  category?: 'spec' | 'theory' | 'compatibility';

  @IsOptional()
  @IsString()
  @MaxLength(200)
  expectedMaterialKeyword?: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  expectedKeywords?: string[];

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  acceptance?: string;

  @IsOptional()
  @IsBoolean()
  enabled?: boolean;
}

@Controller('api/eval')
@NeedLogin()
export class EvalController {
  constructor(private readonly evalService: EvalService) {}

  @Get('cases')
  listCases(@Query() query: GoldenQaCaseListQueryDto): Promise<GoldenQaCaseListResult> {
    return this.evalService.listCases({
      page: query.page ?? 1,
      pageSize: query.pageSize ?? 20,
      enabled: query.enabled,
    });
  }

  @Post('cases')
  createCase(@Body() dto: CreateGoldenQaCaseDto): Promise<GoldenQaCase> {
    return this.evalService.createCase({
      question: dto.question,
      category: dto.category,
      expectedMaterialKeyword: dto.expectedMaterialKeyword,
      expectedKeywords: dto.expectedKeywords,
      acceptance: dto.acceptance,
      enabled: dto.enabled,
    });
  }

  @Patch('cases/:id')
  updateCase(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateGoldenQaCaseDto,
  ): Promise<GoldenQaCase> {
    return this.evalService.updateCase(id, {
      question: dto.question,
      category: dto.category,
      expectedMaterialKeyword: dto.expectedMaterialKeyword,
      expectedKeywords: dto.expectedKeywords,
      acceptance: dto.acceptance,
      enabled: dto.enabled,
    });
  }

  @Delete('cases/:id')
  async deleteCase(
    @Param('id', new ParseUUIDPipe()) id: string,
  ): Promise<{ success: true }> {
    await this.evalService.deleteCase(id);
    return { success: true };
  }

  @Post('run')
  run(@Req() req: Request): Promise<GoldenQaRunResult> {
    const { userId } = req.userContext;
    return this.evalService.runAll(userId);
  }

  @Get('runs')
  listRuns(@Query() query: GoldenQaRunHistoryQueryDto): Promise<GoldenQaRunHistoryListResult> {
    return this.evalService.listRuns({
      page: query.page ?? 1,
      pageSize: query.pageSize ?? 20,
    });
  }
}
