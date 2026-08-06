export interface Shipment {
  trackingNumber: string;
  recipientName: string;
  phoneTail: string;
  courier: string;
}

export interface RejectedShipment {
  trackingNumber: string;
  recipientName: string;
  phoneTail: string;
  reason: string;
}

const DEFAULT_COURIER = '中通快递';
const SHIPMENT_PATTERN =
  /(?<tracking>\d{10,30})\s*(?:(?<nameWithTail>[^\[\]【】,，:：\r\n]+?)\s*[\[【](?<tail>\d{4})[\]】]|(?<nameWithoutTail>[^\d\[\]【】,，:：\r\n]+))/gu;
const WHITESPACE_PATTERN = /\s/u;

export function parseShipmentsFromText(
  text: string,
  courier: string = DEFAULT_COURIER,
): Shipment[] {
  const shipments: Shipment[] = [];
  const matches: RegExpStringIterator<RegExpExecArray> =
    text.matchAll(SHIPMENT_PATTERN);

  for (const match of matches) {
    const recipientName: string = matchedName(match);
    if (hasInnerWhitespace(recipientName)) {
      continue;
    }

    shipments.push({
      trackingNumber: match.groups?.tracking ?? '',
      recipientName,
      phoneTail: normalizePhoneTail(match.groups?.tail ?? ''),
      courier: courier.trim() || DEFAULT_COURIER,
    });
  }

  return shipments.filter((shipment: Shipment) => {
    return Boolean(shipment.trackingNumber && shipment.recipientName);
  });
}

export function rejectedShipmentsFromText(text: string): RejectedShipment[] {
  const rejectedShipments: RejectedShipment[] = [];
  const matches: RegExpStringIterator<RegExpExecArray> =
    text.matchAll(SHIPMENT_PATTERN);

  for (const match of matches) {
    const recipientName: string = matchedName(match);
    if (!hasInnerWhitespace(recipientName)) {
      continue;
    }

    rejectedShipments.push({
      trackingNumber: match.groups?.tracking ?? '',
      recipientName,
      phoneTail: normalizePhoneTail(match.groups?.tail ?? ''),
      reason: '姓名包含空格',
    });
  }

  return rejectedShipments;
}

export function shipmentDisplayKey(shipment: Shipment | RejectedShipment): string {
  if (!shipment.phoneTail) {
    return shipment.recipientName;
  }
  return `${shipment.recipientName}[${shipment.phoneTail}]`;
}

function matchedName(match: RegExpExecArray): string {
  const groups: Record<string, string | undefined> = match.groups ?? {};
  return (groups.nameWithTail ?? groups.nameWithoutTail ?? '').trim();
}

function hasInnerWhitespace(value: string): boolean {
  return WHITESPACE_PATTERN.test(value);
}

function normalizePhoneTail(value: string): string {
  const digits: string = value.replace(/\D/gu, '');
  return digits.slice(-4);
}
