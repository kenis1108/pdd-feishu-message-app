import { Injectable, Logger } from '@nestjs/common';
import { createHash } from 'crypto';

import { FeishuOpenApiClient } from './feishu-openapi.client';
import {
  parseShipmentsFromText,
  rejectedShipmentsFromText,
  shipmentDisplayKey,
  type RejectedShipment,
  type Shipment,
} from './shipment-message.parser';

export interface FeishuEventResult {
  ok: boolean;
  ignored: boolean;
  created: number;
  skipped: number;
  rejected: number;
}

interface MessageEvent {
  chatId: string;
  senderType: string;
  text: string;
  messageId: string;
}

const DEFAULT_COURIER = '中通快递';

@Injectable()
export class FeishuEventService {
  private readonly logger = new Logger(FeishuEventService.name);

  constructor(private readonly feishuClient: FeishuOpenApiClient) {}

  async handleEventPayload(payload: Record<string, unknown>): Promise<FeishuEventResult> {
    const messageEvent: MessageEvent = extractMessageEvent(payload);
    const configuredChatId: string = process.env.FEISHU_CHAT_ID?.trim() ?? '';
    if (!configuredChatId) {
      throw new Error('缺少环境变量: FEISHU_CHAT_ID');
    }

    if (messageEvent.chatId !== configuredChatId) {
      return emptyResult(true);
    }

    if (['app', 'bot'].includes(messageEvent.senderType)) {
      return emptyResult(true);
    }

    const rejectedShipments: RejectedShipment[] = rejectedShipmentsFromText(
      messageEvent.text,
    );
    for (const rejectedShipment of rejectedShipments) {
      await this.notifyRejectedShipment(rejectedShipment, messageEvent.messageId);
    }

    const shipments: Shipment[] = parseShipmentsFromText(
      messageEvent.text,
      process.env.FEISHU_COURIER?.trim() || DEFAULT_COURIER,
    );
    if (!shipments.length) {
      if (!rejectedShipments.length) {
        this.logger.log(`忽略未识别消息: ${messageEvent.text}`);
      }
      return {
        ok: true,
        ignored: false,
        created: 0,
        skipped: 0,
        rejected: rejectedShipments.length,
      };
    }

    let created = 0;
    let skipped = 0;
    for (const shipment of shipments) {
      const record = await this.feishuClient.createPendingRecord(
        shipment,
        messageEvent.text,
        messageEvent.messageId,
      );
      const fields: Record<string, unknown> =
        (record.fields as Record<string, unknown> | undefined) ?? {};
      if (fields.skipped === true) {
        skipped += 1;
        this.logger.log(
          `跳过重复: ${shipmentDisplayKey(shipment)} ${shipment.trackingNumber}`,
        );
        continue;
      }

      created += 1;
      this.logger.log(
        `已入表: ${shipmentDisplayKey(shipment)} ${shipment.trackingNumber}`,
      );
    }

    return {
      ok: true,
      ignored: false,
      created,
      skipped,
      rejected: rejectedShipments.length,
    };
  }

  private async notifyRejectedShipment(
    rejectedShipment: RejectedShipment,
    messageId: string,
  ): Promise<void> {
    if (!notifyEnabled()) {
      return;
    }

    const chatId: string =
      process.env.FEISHU_NOTIFY_CHAT_ID?.trim() ??
      process.env.FEISHU_CHAT_ID?.trim() ??
      '';
    if (!chatId) {
      this.logger.warn('缺少通知群 ID，无法发送手动发货提醒');
      return;
    }

    const message: string = formatRejectedShipmentMessage(rejectedShipment);
    try {
      await this.feishuClient.sendTextMessage(
        chatId,
        message,
        rejectedShipmentNotificationKey(
          messageId,
          rejectedShipment.trackingNumber,
        ),
      );
      this.logger.log(
        `已发送手动发货提醒: ${shipmentDisplayKey(rejectedShipment)}`,
      );
    } catch (error) {
      this.logger.warn(
        `发送手动发货提醒失败: ${formatError(error)}`,
      );
    }
  }
}

function extractMessageEvent(payload: Record<string, unknown>): MessageEvent {
  const event: Record<string, unknown> = asRecord(payload.event);
  const message: Record<string, unknown> = asRecord(event.message);
  const sender: Record<string, unknown> = asRecord(event.sender);

  return {
    chatId: textValue(message.chat_id) || textValue(event.chat_id),
    senderType: textValue(sender.sender_type) || textValue(event.sender_type),
    text: extractMessageText(message.content ?? event.content ?? payload.content),
    messageId:
      textValue(message.message_id) ||
      textValue(event.message_id) ||
      textValue(payload.message_id),
  };
}

function extractMessageText(content: unknown): string {
  if (typeof content === 'string') {
    try {
      const parsedContent: Record<string, unknown> = asRecord(JSON.parse(content));
      return (
        textValue(parsedContent.text) ||
        textValue(parsedContent.content) ||
        content
      );
    } catch (_error) {
      return content;
    }
  }

  const contentRecord: Record<string, unknown> = asRecord(content);
  return textValue(contentRecord.text) || textValue(contentRecord.content);
}

function formatRejectedShipmentMessage(rejectedShipment: RejectedShipment): string {
  const lines: string[] = [
    '无法自动发货，请手动发货',
    `快递单号：${rejectedShipment.trackingNumber}`,
    `姓名：${rejectedShipment.recipientName}`,
  ];
  if (rejectedShipment.phoneTail) {
    lines.push(`手机尾号：${rejectedShipment.phoneTail}`);
  }
  lines.push(`原因：${rejectedShipment.reason}`);
  return lines.join('\n');
}

function rejectedShipmentNotificationKey(
  messageId: string,
  trackingNumber: string,
): string {
  const digest: string = createHash('sha1')
    .update(`${messageId}:${trackingNumber}`)
    .digest('hex');
  return `manual-${digest.slice(0, 24)}`;
}

function notifyEnabled(): boolean {
  const value: string = process.env.FEISHU_NOTIFY_ENABLED?.trim().toLowerCase() ?? '1';
  return !['0', 'false', 'no', 'off'].includes(value);
}

function emptyResult(ignored: boolean): FeishuEventResult {
  return {
    ok: true,
    ignored,
    created: 0,
    skipped: 0,
    rejected: 0,
  };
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

function formatError(error: unknown): string {
  if (error instanceof Error) {
    return error.stack ?? error.message;
  }
  return String(error);
}
