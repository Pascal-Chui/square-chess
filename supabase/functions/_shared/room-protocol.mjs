// Protocol version is NOT a room revision or a persistence schema version.
// V1 accepts clients that omit this field (the original 0.5.x contract).
export const ROOM_PROTOCOL_VERSION = 1;
/** @param {unknown} version */
export const supportsRoomProtocol = version => version === undefined || version === ROOM_PROTOCOL_VERSION;
