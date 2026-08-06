import {
  Body,
  Controller,
  Get,
  HttpCode,
  Post,
} from '@nestjs/common';

import {
  FeishuEventService,
  type FeishuEventResult,
} from './feishu-event.service';
import { extractChallenge, verifyEventToken } from './feishu-event.payload';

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
