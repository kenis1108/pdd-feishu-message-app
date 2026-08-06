import { Module } from '@nestjs/common';

import { FeishuAutomation } from './feishu.automation';
import { FeishuEventController } from './feishu-event.controller';
import { FeishuEventService } from './feishu-event.service';
import { FeishuOpenApiClient } from './feishu-openapi.client';

@Module({
  controllers: [FeishuEventController],
  providers: [FeishuAutomation, FeishuEventService, FeishuOpenApiClient],
})
export class FeishuModule {}
