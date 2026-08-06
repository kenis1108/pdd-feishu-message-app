import { Logger } from '@nestjs/common';
import { Automation, BindTrigger } from '@lark-apaas/fullstack-nestjs-core';

import { FeishuEventService } from './feishu-event.service';
import { asRecord, extractChallenge, verifyEventToken } from './feishu-event.payload';

interface TaskHandlerArgs {
  content: {
    input: string;
  };
}

interface WebhookEvent {
  body: string;
  method: string;
  path: string;
}

interface AutomationResponse {
  ok: boolean;
  ignored?: boolean;
  created?: number;
  skipped?: number;
  rejected?: number;
  challenge?: string;
}

export const FEISHU_MESSAGE_WEBHOOK_TRIGGER = 'feishuMessageWebhook';

@Automation()
export class FeishuAutomation {
  private readonly logger = new Logger(FeishuAutomation.name);

  constructor(private readonly feishuEventService: FeishuEventService) {}

  @BindTrigger(FEISHU_MESSAGE_WEBHOOK_TRIGGER)
  async handleWebhook(event: TaskHandlerArgs): Promise<AutomationResponse> {
    const webhookEvent: WebhookEvent = parseWebhookEvent(event.content.input);
    this.logger.log(
      `处理飞书事件 webhook: ${webhookEvent.method} ${webhookEvent.path}`,
    );

    const payload: Record<string, unknown> = parseJsonRecord(webhookEvent.body);
    const challenge: string = extractChallenge(payload);
    if (challenge) {
      return { ok: true, challenge };
    }

    verifyEventToken(payload);
    return this.feishuEventService.handleEventPayload(payload);
  }
}

function parseWebhookEvent(input: string): WebhookEvent {
  const value: Record<string, unknown> = parseJsonRecord(input);
  return {
    body: textValue(value.body),
    method: textValue(value.method),
    path: textValue(value.path),
  };
}

function parseJsonRecord(value: string): Record<string, unknown> {
  try {
    return asRecord(JSON.parse(value));
  } catch (error) {
    throw new Error(`JSON 解析失败: ${formatError(error)}`);
  }
}

function textValue(value: unknown): string {
  if (value === null || value === undefined) {
    return '';
  }
  return String(value);
}

function formatError(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }
  return String(error);
}
