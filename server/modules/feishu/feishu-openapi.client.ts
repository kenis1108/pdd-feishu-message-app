import { Injectable, Logger } from '@nestjs/common';
import axios, { type AxiosInstance, type AxiosResponse } from 'axios';

import type { Shipment } from './shipment-message.parser';

interface FeishuEnvelope<TData> {
  code: number;
  msg?: string;
  data?: TData;
}

interface TenantAccessTokenResponse {
  code: number;
  msg?: string;
  tenant_access_token?: string;
  expire?: number;
}

interface BitableRecord {
  record_id?: string;
  fields?: Record<string, unknown>;
}

interface BitableRecordListData {
  items?: BitableRecord[];
  has_more?: boolean;
  page_token?: string;
}

interface BitableFieldItem {
  field_name?: string;
  name?: string;
}

interface BitableFieldListData {
  items?: BitableFieldItem[];
}

interface BitableCreateRecordData {
  record?: BitableRecord;
}

interface MessageSendData {
  message_id?: string;
}

interface FeishuRuntimeConfig {
  appId: string;
  appSecret: string;
  apiBase: string;
}

const DEFAULT_API_BASE = 'https://open.feishu.cn/open-apis';
const TOKEN_REFRESH_BUFFER_MS = 60_000;

@Injectable()
export class FeishuOpenApiClient {
  private readonly logger = new Logger(FeishuOpenApiClient.name);
  private readonly http: AxiosInstance = axios.create({ timeout: 30_000 });
  private tenantAccessToken = '';
  private tenantAccessTokenExpiresAt = 0;

  async listRecords(
    baseToken: string,
    tableId: string,
    pageSize: number = 100,
  ): Promise<BitableRecord[]> {
    const records: BitableRecord[] = [];
    let pageToken = '';

    while (true) {
      const params: Record<string, string | number> = { page_size: pageSize };
      if (pageToken) {
        params.page_token = pageToken;
      }

      const data: BitableRecordListData =
        await this.request<BitableRecordListData>(
          'GET',
          `/bitable/v1/apps/${baseToken}/tables/${tableId}/records`,
          { params },
        );

      records.push(...(data.items ?? []));
      if (!data.has_more) {
        return records;
      }

      pageToken = data.page_token ?? '';
      if (!pageToken) {
        return records;
      }
    }
  }

  async listFieldNames(baseToken: string, tableId: string): Promise<Set<string>> {
    const data: BitableFieldListData =
      await this.request<BitableFieldListData>(
        'GET',
        `/bitable/v1/apps/${baseToken}/tables/${tableId}/fields`,
      );

    const names: Set<string> = new Set<string>();
    for (const item of data.items ?? []) {
      const name: string = item.field_name ?? item.name ?? '';
      if (name) {
        names.add(name);
      }
    }
    return names;
  }

  async createPendingRecord(
    shipment: Shipment,
    rawMessage: string,
    messageId: string,
  ): Promise<BitableRecord> {
    const config: QueueConfig = getQueueConfig();
    if (
      messageId &&
      (await this.sourceRecordExists(config, shipment, messageId))
    ) {
      return { record_id: '', fields: { skipped: true } };
    }

    const fields: Record<string, unknown> = {
      [config.fields.tracking]: shipment.trackingNumber,
      [config.fields.name]: shipment.recipientName,
      [config.fields.phoneTail]: shipment.phoneTail,
      [config.fields.courier]: shipment.courier,
      [config.fields.status]: config.statuses.pending,
      [config.fields.rawMessage]: rawMessage,
      [config.fields.messageId]: messageId,
    };

    const filteredFields: Record<string, unknown> =
      await this.filterExistingFields(config, fields);
    const data: BitableCreateRecordData =
      await this.request<BitableCreateRecordData>(
        'POST',
        `/bitable/v1/apps/${config.baseToken}/tables/${config.tableId}/records`,
        { data: { fields: filteredFields } },
      );

    return data.record ?? {};
  }

  async sendTextMessage(
    chatId: string,
    text: string,
    idempotencyKey: string,
  ): Promise<MessageSendData> {
    const content: string = JSON.stringify({ text });
    const data: MessageSendData = await this.request<MessageSendData>(
      'POST',
      '/im/v1/messages',
      {
        params: { receive_id_type: 'chat_id' },
        data: {
          receive_id: chatId,
          msg_type: 'text',
          content,
          uuid: idempotencyKey.slice(0, 50),
        },
      },
    );
    return data;
  }

  private async sourceRecordExists(
    config: QueueConfig,
    shipment: Shipment,
    messageId: string,
  ): Promise<boolean> {
    const records: BitableRecord[] = await this.listRecords(
      config.baseToken,
      config.tableId,
    );

    return records.some((record: BitableRecord): boolean => {
      const fields: Record<string, unknown> = record.fields ?? {};
      return (
        cellText(fields[config.fields.messageId]) === messageId &&
        cellText(fields[config.fields.tracking]) === shipment.trackingNumber
      );
    });
  }

  private async filterExistingFields(
    config: QueueConfig,
    fields: Record<string, unknown>,
  ): Promise<Record<string, unknown>> {
    try {
      const fieldNames: Set<string> = await this.listFieldNames(
        config.baseToken,
        config.tableId,
      );
      if (!fieldNames.size) {
        return fields;
      }

      const filtered: Record<string, unknown> = {};
      for (const [name, value] of Object.entries(fields)) {
        if (fieldNames.has(name)) {
          filtered[name] = value;
        }
      }
      return filtered;
    } catch (error) {
      this.logger.warn(
        `读取 Base 字段失败，按默认字段写入：${formatError(error)}`,
      );
      return fields;
    }
  }

  private async request<TData>(
    method: 'GET' | 'POST' | 'PUT',
    path: string,
    options: {
      params?: Record<string, string | number>;
      data?: Record<string, unknown>;
    } = {},
  ): Promise<TData> {
    const config: FeishuRuntimeConfig = getFeishuRuntimeConfig();
    const token: string = await this.getTenantAccessToken(config);
    const response: AxiosResponse<FeishuEnvelope<TData>> =
      await this.http.request<FeishuEnvelope<TData>>({
        method,
        url: `${config.apiBase}${path}`,
        params: options.params,
        data: options.data,
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json; charset=utf-8',
        },
      });

    if (response.data.code !== 0) {
      throw new Error(
        `飞书 API 错误 ${response.data.code}: ${
          response.data.msg ?? JSON.stringify(response.data)
        }`,
      );
    }

    return (response.data.data ?? {}) as TData;
  }

  private async getTenantAccessToken(
    config: FeishuRuntimeConfig,
  ): Promise<string> {
    const now: number = Date.now();
    if (
      this.tenantAccessToken &&
      now < this.tenantAccessTokenExpiresAt - TOKEN_REFRESH_BUFFER_MS
    ) {
      return this.tenantAccessToken;
    }

    const response: AxiosResponse<TenantAccessTokenResponse> =
      await this.http.post<TenantAccessTokenResponse>(
        `${config.apiBase}/auth/v3/tenant_access_token/internal`,
        {
          app_id: config.appId,
          app_secret: config.appSecret,
        },
        {
          headers: { 'Content-Type': 'application/json; charset=utf-8' },
        },
      );

    if (response.data.code !== 0 || !response.data.tenant_access_token) {
      throw new Error(
        `获取 tenant_access_token 失败 ${response.data.code}: ${
          response.data.msg ?? JSON.stringify(response.data)
        }`,
      );
    }

    this.tenantAccessToken = response.data.tenant_access_token;
    this.tenantAccessTokenExpiresAt =
      now + Number(response.data.expire ?? 7200) * 1000;
    return this.tenantAccessToken;
  }
}

interface QueueConfig {
  baseToken: string;
  tableId: string;
  fields: {
    tracking: string;
    name: string;
    phoneTail: string;
    courier: string;
    status: string;
    rawMessage: string;
    messageId: string;
  };
  statuses: {
    pending: string;
  };
}

function getFeishuRuntimeConfig(): FeishuRuntimeConfig {
  return {
    appId: requiredEnv('FEISHU_APP_ID'),
    appSecret: requiredEnv('FEISHU_APP_SECRET'),
    apiBase: process.env.FEISHU_API_BASE?.trim() || DEFAULT_API_BASE,
  };
}

function getQueueConfig(): QueueConfig {
  return {
    baseToken: requiredEnv('FEISHU_BASE_TOKEN'),
    tableId: requiredEnv('FEISHU_TABLE_ID'),
    fields: {
      tracking: '快递单号',
      name: '姓名',
      phoneTail: '手机尾号',
      courier: '快递公司',
      status: '状态',
      rawMessage: '消息原文',
      messageId: '消息ID',
    },
    statuses: {
      pending: '待发货',
    },
  };
}

function requiredEnv(name: string): string {
  const value: string = process.env[name]?.trim() ?? '';
  if (!value) {
    throw new Error(`缺少环境变量: ${name}`);
  }
  return value;
}

function cellText(value: unknown): string {
  if (value === null || value === undefined) {
    return '';
  }
  if (typeof value === 'string') {
    return value.trim();
  }
  if (typeof value === 'number' || typeof value === 'boolean') {
    return String(value).trim();
  }
  if (Array.isArray(value)) {
    return value.map((item: unknown): string => cellText(item)).join('').trim();
  }
  if (typeof value === 'object') {
    const record: Record<string, unknown> = value as Record<string, unknown>;
    for (const key of ['text', 'name', 'value', 'email', 'phone']) {
      if (key in record) {
        return cellText(record[key]);
      }
    }
  }
  return String(value).trim();
}

function formatError(error: unknown): string {
  if (error instanceof Error) {
    return error.stack ?? error.message;
  }
  return String(error);
}
