import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  HttpCode,
  Post,
} from '@nestjs/common';

import {
  FeishuEventService,
  type FeishuEventResult,
} from './feishu-event.service';

interface FeishuEventResponse extends FeishuEventResult {
  challenge?: string;
}

@Controller('feishu')
export class FeishuEventController {
  constructor(private readonly feishuEventService: FeishuEventService) {}

  @Get('health')
  health(): { ok: boolean } {
    return { ok: true };
  }

  @Post('events')
  @HttpCode(200)
  async receiveEvent(
    @Body() payload: Record<string, unknown>,
  ): Promise<FeishuEventResponse> {
    const challenge: string = extractChallenge(payload);
    if (challenge) {
      return {
        ok: true,
        ignored: false,
        created: 0,
        skipped: 0,
        rejected: 0,
        challenge,
      };
    }

    verifyEventToken(payload);
    return this.feishuEventService.handleEventPayload(payload);
  }
}

function extractChallenge(payload: Record<string, unknown>): string {
  if (typeof payload.challenge === 'string') {
    return payload.challenge;
  }

  const event: Record<string, unknown> = asRecord(payload.event);
  if (typeof event.challenge === 'string') {
    return event.challenge;
  }

  return '';
}

function verifyEventToken(payload: Record<string, unknown>): void {
  const expectedToken: string =
    process.env.FEISHU_EVENT_VERIFY_TOKEN?.trim() ?? '';
  if (!expectedToken) {
    return;
  }

  const header: Record<string, unknown> = asRecord(payload.header);
  const actualToken: string =
    textValue(header.token) || textValue(payload.token);
  if (actualToken !== expectedToken) {
    throw new ForbiddenException('飞书事件 token 校验失败');
  }
}

function asRecord(value: unknown): Record<string, unknown> {
  if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return {};
}

function textValue(value: unknown): string {
  if (value === null || value === undefined) {
    return '';
  }
  return String(value);
}
