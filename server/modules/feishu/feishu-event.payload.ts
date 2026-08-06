import { ForbiddenException } from '@nestjs/common';

export function extractChallenge(payload: Record<string, unknown>): string {
  if (typeof payload.challenge === 'string') {
    return payload.challenge;
  }

  const event: Record<string, unknown> = asRecord(payload.event);
  if (typeof event.challenge === 'string') {
    return event.challenge;
  }

  return '';
}

export function verifyEventToken(payload: Record<string, unknown>): void {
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

export function asRecord(value: unknown): Record<string, unknown> {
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
