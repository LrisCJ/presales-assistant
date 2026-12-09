import { Body, Controller, Get, Post, Query, Req } from '@nestjs/common';
import { NeedLogin } from '@lark-apaas/fullstack-nestjs-core';
import type { Request } from 'express';
import { IsOptional, IsString, MaxLength } from 'class-validator';

import type { ChatResponse, FeedbackResult, QaHistoryListResult } from '@shared/api.interface';
import { ChatRequestDto, FeedbackDto, QaHistoryQueryDto } from './chat.dto';
import { ChatService } from './chat.service';

/** 反馈接口在既有 DTO 上追加可选纠正文本（用户给出的正确说法） */
class FeedbackWithCorrectionDto extends FeedbackDto {
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  correction?: string;
}

@Controller('api/chat')
@NeedLogin()
export class ChatController {
  constructor(private readonly chatService: ChatService) {}

  @Post()
  answer(@Req() req: Request, @Body() dto: ChatRequestDto): Promise<ChatResponse> {
    const { userId } = req.userContext;
    return this.chatService.answer(
      dto.question,
      userId,
      dto.sessionId,
      dto.channel ?? 'web',
      dto.historyText,
      dto.image,
    );
  }

  @Get('history')
  history(@Req() req: Request, @Query() query: QaHistoryQueryDto): Promise<QaHistoryListResult> {
    const { userId } = req.userContext;
    return this.chatService.listHistory(userId, {
      page: query.page ?? 1,
      pageSize: query.pageSize ?? 20,
      sessionId: query.sessionId,
    });
  }

  @Post('feedback')
  feedback(
    @Req() req: Request,
    @Body() dto: FeedbackWithCorrectionDto,
  ): Promise<FeedbackResult> {
    const { userId } = req.userContext;
    return this.chatService.saveFeedback(dto.id, dto.feedback, dto.correction, userId);
  }
}
