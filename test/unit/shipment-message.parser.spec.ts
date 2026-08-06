import {
  parseShipmentsFromText,
  rejectedShipmentsFromText,
  shipmentDisplayKey,
} from '../../server/modules/feishu/shipment-message.parser';

describe('shipment message parser', () => {
  it('parses shipment with phone tail', () => {
    const shipments = parseShipmentsFromText(
      '79022176973123甜甜[2188]',
      '中通快递',
    );

    expect(shipments).toEqual([
      {
        trackingNumber: '79022176973123',
        recipientName: '甜甜',
        phoneTail: '2188',
        courier: '中通快递',
      },
    ]);
    expect(shipmentDisplayKey(shipments[0])).toBe('甜甜[2188]');
  });

  it('parses shipment without phone tail', () => {
    const shipments = parseShipmentsFromText(
      '79022408652328来好好',
      '中通快递',
    );

    expect(shipments).toEqual([
      {
        trackingNumber: '79022408652328',
        recipientName: '来好好',
        phoneTail: '',
        courier: '中通快递',
      },
    ]);
  });

  it('rejects names containing whitespace', () => {
    const text = '79022176973123甜 甜[2188]';

    expect(parseShipmentsFromText(text, '中通快递')).toEqual([]);
    expect(rejectedShipmentsFromText(text)).toEqual([
      {
        trackingNumber: '79022176973123',
        recipientName: '甜 甜',
        phoneTail: '2188',
        reason: '姓名包含空格',
      },
    ]);
  });
});
