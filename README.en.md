# PDD shipment message ingest

A Lark (Feishu) group-message parsing service hosted on Miaoda. It only receives group message events and writes tracking numbers into a Bitable; actually shipping in the Pinduoduo backend is still done by the local `pdd-base-worker`.

[中文](README.md) | English

## Callback URL

The Feishu Open Platform `im.message.receive_v1` event callback should point at the runtime URL of the Miaoda webhook automation trigger.

The trigger name is fixed:

```text
feishuMessageWebhook
```

Regular app routes are behind the Miaoda login gateway and are only useful for debugging while signed in:

```text
<online_url>/feishu/health
```

## Environment variables

Already synced to online:

- `FEISHU_BASE_TOKEN`
- `FEISHU_TABLE_ID`
- `FEISHU_CHAT_ID`
- `FEISHU_NOTIFY_ENABLED`
- `FEISHU_COURIER`

Still to configure online:

- `FEISHU_APP_ID`: the bot app ID that receives group message events, usually `cli_xxx`
- `FEISHU_APP_SECRET`: that app's secret
- `FEISHU_EVENT_VERIFY_TOKEN`: the Verification Token from the event subscription

The bot needs permission to write Bitable, send group messages and receive group message events, and it must be a member of the `PDD发货` group.

## Related repo

The shipping side lives in [pdd-auto-ship-rpa](https://github.com/kenis1108/pdd-auto-ship-rpa).
