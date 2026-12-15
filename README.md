# PDD 发货消息入表

托管在妙搭的飞书群消息解析服务。它只负责接收飞书群消息事件，把快递单号写入多维表格；拼多多后台发货仍由本机 `pdd-base-worker` 处理。

中文 | [English](README.en.md)

## 回调地址

飞书开放平台的 `im.message.receive_v1` 事件回调应配到妙搭 webhook 自动化触发器的 runtime URL。

触发器名固定为：

```text
feishuMessageWebhook
```

普通应用路由会被妙搭登录网关保护，仅用于登录态下调试：

```text
<online_url>/feishu/health
```

## 环境变量

已同步到 online 的变量：

- `FEISHU_BASE_TOKEN`
- `FEISHU_TABLE_ID`
- `FEISHU_CHAT_ID`
- `FEISHU_NOTIFY_ENABLED`
- `FEISHU_COURIER`

仍需在 online 配置的变量：

- `FEISHU_APP_ID`：接收群消息事件的飞书机器人应用 ID，通常是 `cli_xxx`
- `FEISHU_APP_SECRET`：上面应用的 app secret
- `FEISHU_EVENT_VERIFY_TOKEN`：飞书事件订阅中的 Verification Token

机器人应用需要具备写 Base、发送群消息、接收群消息事件所需权限，并且机器人必须在 `PDD发货` 群内。

## 相关仓库

发货本体在 [pdd-auto-ship-rpa](https://github.com/kenis1108/pdd-auto-ship-rpa)。
