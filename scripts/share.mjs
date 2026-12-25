// Packs and unpacks Ferro's share code (SSF1:) in Node. The JSON inside is read and written by ferro.js.
import { inflateRawSync, deflateRawSync } from 'node:zlib';
import '../ferro.js';
const Ferro = globalThis.FerroCode;

// The base64url part of a share code -> its JSON. Raw-deflated as a rule; plain JSON where a device could not compress.
export function unpack(b64) {
  const bytes = Buffer.from(b64.replace(/-/g, '+').replace(/_/g, '/'), 'base64');
  let text;
  try { text = inflateRawSync(bytes, { maxOutputLength: Ferro.JSON_MAX }).toString('utf8'); }
  catch { text = bytes.toString('utf8'); }
  if (Buffer.byteLength(text) > Ferro.JSON_MAX) throw new Error('the code unpacks to more than Ferro reads');
  return JSON.parse(text);
}

// A grain's fields -> the share code Ferro reads: SSF1: and base64url of the raw-deflated JSON, no padding.
export function pack(grain) {
  return Ferro.PREFIX + deflateRawSync(Buffer.from(JSON.stringify(Ferro.toShare(grain)), 'utf8')).toString('base64url');
}
