import { Capacitor, registerPlugin } from '@capacitor/core';
import type { Bill, BillItem, PosBillConfig, Shop } from '@/lib/types';

interface NativeTcpPrinterPlugin {
  send(options: { host: string; port: number; dataBase64: string }): Promise<{ ok: boolean }>;
}

interface DesktopUpdateProgress {
  percent: number | null;
  receivedBytes: number;
  totalBytes: number;
}

interface DesktopBridge {
  isDesktopApp?: boolean;
  platform?: string;
  appVersion?: string;
  sendTcp?: (options: {
    host: string;
    port: number;
    dataBase64: string;
  }) => Promise<{ ok: boolean }>;
  listPrinters?: () => Promise<Array<{ name: string; displayName?: string; isDefault?: boolean }>>;
  printHtml?: (options: {
    html: string;
    deviceName?: string;
    silent?: boolean;
  }) => Promise<{ ok: boolean; reason?: string | null }>;
  saveCredentials?: (creds: { email: string; password: string }) => Promise<{ ok: boolean }>;
  loadCredentials?: () => Promise<{ email: string; password: string } | null>;
  clearCredentials?: () => Promise<{ ok: boolean }>;
  installUpdate?: (
    url: string
  ) => Promise<{ ok: boolean; mode: 'installer' | 'browser'; filePath?: string; reason?: string }>;
  onUpdateProgress?: (cb: (progress: DesktopUpdateProgress) => void) => () => void;
}

declare global {
  interface Window {
    businessBuddyDesktop?: DesktopBridge;
  }
}

const NativeTcpPrinter = registerPlugin<NativeTcpPrinterPlugin>('NativeTcpPrinter');

export function isNativeMobileApp(): boolean {
  return Capacitor.isNativePlatform();
}

export function isDesktopApp(): boolean {
  return typeof window !== 'undefined' && Boolean(window.businessBuddyDesktop?.isDesktopApp);
}

export type PrinterRole = 'reception' | 'kitchen';
export type PrinterTransport = 'usb' | 'serial' | 'wifi';
export type WifiPrintMode = 'relay' | 'http';

export interface PairedPrinterInfo {
  role: PrinterRole;
  transport: PrinterTransport;
  name: string;
  vendorId?: number;
  productId?: number;
  serialNumber?: string;
  baudRate?: number;
  ip?: string;
  port?: number;
  wifiMode?: WifiPrintMode;
  bridgeUrl?: string;
  pairedAt: string;
}

export const DEFAULT_WIFI_BRIDGE_URL = 'http://127.0.0.1:9101/print';

interface USBEndpointLike {
  endpointNumber: number;
  direction: 'in' | 'out';
  type: 'bulk' | 'interrupt' | 'isochronous';
}

interface USBAlternateInterfaceLike {
  interfaceClass: number;
  endpoints: USBEndpointLike[];
}

interface USBInterfaceLike {
  interfaceNumber: number;
  alternate: USBAlternateInterfaceLike;
  alternates: USBAlternateInterfaceLike[];
}

interface USBConfigurationLike {
  configurationValue: number;
  interfaces: USBInterfaceLike[];
}

interface USBDeviceLike {
  vendorId: number;
  productId: number;
  productName?: string;
  manufacturerName?: string;
  serialNumber?: string;
  configuration: USBConfigurationLike | null;
  configurations?: USBConfigurationLike[];
  open: () => Promise<void>;
  close: () => Promise<void>;
  selectConfiguration: (configurationValue: number) => Promise<void>;
  claimInterface: (interfaceNumber: number) => Promise<void>;
  releaseInterface: (interfaceNumber: number) => Promise<void>;
  transferOut: (endpointNumber: number, data: BufferSource) => Promise<{ status: string }>;
}

interface NavigatorUsbLike {
  getDevices: () => Promise<USBDeviceLike[]>;
  requestDevice: (options: { filters: Array<{ classCode?: number }> }) => Promise<USBDeviceLike>;
}

interface SerialPortLike {
  getInfo: () => { usbVendorId?: number; usbProductId?: number };
  open: (options: { baudRate: number }) => Promise<void>;
  close: () => Promise<void>;
  writable: WritableStream<Uint8Array> | null;
}

interface NavigatorSerialLike {
  getPorts: () => Promise<SerialPortLike[]>;
  requestPort: () => Promise<SerialPortLike>;
}

export function isWebUsbSupported(): boolean {
  return typeof navigator !== 'undefined' && 'usb' in navigator;
}

export function isWebSerialSupported(): boolean {
  return typeof navigator !== 'undefined' && 'serial' in navigator;
}

function getUsbApi(): NavigatorUsbLike | null {
  if (!isWebUsbSupported()) return null;
  return (navigator as unknown as { usb: NavigatorUsbLike }).usb;
}

function getSerialApi(): NavigatorSerialLike | null {
  if (!isWebSerialSupported()) return null;
  return (navigator as unknown as { serial: NavigatorSerialLike }).serial;
}

function storageKey(shopId?: string | null): string {
  return `pos_dual_printers_${shopId || 'default'}`;
}

export function getPairedPrinters(
  shopId?: string | null
): Partial<Record<PrinterRole, PairedPrinterInfo>> {
  try {
    const raw = localStorage.getItem(storageKey(shopId));
    if (!raw) return {};
    return JSON.parse(raw) as Partial<Record<PrinterRole, PairedPrinterInfo>>;
  } catch {
    return {};
  }
}

export function getPairedPrinter(
  role: PrinterRole,
  shopId?: string | null
): PairedPrinterInfo | null {
  return getPairedPrinters(shopId)[role] ?? null;
}

function savePairedPrinter(info: PairedPrinterInfo, shopId?: string | null): void {
  try {
    const current = getPairedPrinters(shopId);
    current[info.role] = info;
    localStorage.setItem(storageKey(shopId), JSON.stringify(current));
  } catch {
    // Ignore storage errors
  }
}

export function unpairPrinter(role: PrinterRole, shopId?: string | null): void {
  try {
    const current = getPairedPrinters(shopId);
    delete current[role];
    localStorage.setItem(storageKey(shopId), JSON.stringify(current));
  } catch {
    // Ignore storage errors
  }
}

export async function pairUsbPrinter(
  role: PrinterRole,
  shopId?: string | null
): Promise<{ info?: PairedPrinterInfo; error?: string }> {
  const usb = getUsbApi();
  if (!usb) {
    return {
      error: 'WebUSB is not supported in this browser. Use Google Chrome or Microsoft Edge.',
    };
  }
  try {
    const device = await usb.requestDevice({ filters: [] });
    const label =
      [device.manufacturerName, device.productName].filter(Boolean).join(' ').trim() ||
      `USB Printer (${device.vendorId.toString(16)}:${device.productId.toString(16)})`;

    const info: PairedPrinterInfo = {
      role,
      transport: 'usb',
      name: label,
      vendorId: device.vendorId,
      productId: device.productId,
      serialNumber: device.serialNumber,
      pairedAt: new Date().toISOString(),
    };
    savePairedPrinter(info, shopId);
    return { info };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'USB pairing cancelled.';
    if (/no device selected|cancelled/i.test(msg)) {
      return { error: 'No USB device was selected.' };
    }
    return { error: msg };
  }
}

export async function pairSerialPrinter(
  role: PrinterRole,
  shopId?: string | null,
  baudRate = 9600
): Promise<{ info?: PairedPrinterInfo; error?: string }> {
  const serial = getSerialApi();
  if (!serial) {
    return {
      error: 'Web Serial is not supported in this browser. Use Google Chrome or Microsoft Edge.',
    };
  }
  try {
    const port = await serial.requestPort();
    const portInfo = port.getInfo();
    const label =
      portInfo.usbVendorId !== undefined
        ? `USB Serial POS (${portInfo.usbVendorId.toString(16)}:${(portInfo.usbProductId ?? 0).toString(16)})`
        : `Serial POS Printer (${baudRate} baud)`;

    const info: PairedPrinterInfo = {
      role,
      transport: 'serial',
      name: label,
      vendorId: portInfo.usbVendorId,
      productId: portInfo.usbProductId,
      baudRate,
      pairedAt: new Date().toISOString(),
    };
    savePairedPrinter(info, shopId);
    return { info };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Serial pairing cancelled.';
    if (/no port selected|cancelled/i.test(msg)) {
      return { error: 'No serial port was selected.' };
    }
    return { error: msg };
  }
}

async function writeViaUsb(
  info: PairedPrinterInfo,
  bytes: Uint8Array
): Promise<{ ok: boolean; reason?: string }> {
  const usb = getUsbApi();
  if (!usb) return { ok: false, reason: 'WebUSB unavailable.' };

  const devices = await usb.getDevices();
  const device =
    devices.find(
      (d) =>
        d.vendorId === info.vendorId &&
        d.productId === info.productId &&
        (!info.serialNumber || d.serialNumber === info.serialNumber)
    ) ?? devices.find((d) => d.vendorId === info.vendorId && d.productId === info.productId);

  if (!device) {
    return {
      ok: false,
      reason: `${info.name} is disconnected. Plug it in via USB or re-pair in Settings.`,
    };
  }

  let claimedInterface: number | null = null;
  try {
    await device.open();
    if (!device.configuration) {
      const cfgVal = device.configurations?.[0]?.configurationValue ?? 1;
      await device.selectConfiguration(cfgVal);
    }

    const interfaces = device.configuration?.interfaces ?? [];
    // Prefer USB Printer Class (0x07), else any interface with a bulk/interrupt OUT endpoint
    const candidate =
      interfaces.find((iface) =>
        (iface.alternates ?? [iface.alternate]).some(
          (alt) => alt.interfaceClass === 7 && alt.endpoints.some((ep) => ep.direction === 'out')
        )
      ) ??
      interfaces.find((iface) =>
        (iface.alternates ?? [iface.alternate]).some((alt) =>
          alt.endpoints.some((ep) => ep.direction === 'out')
        )
      );

    if (!candidate) {
      return { ok: false, reason: `No writable USB OUT endpoint found on ${info.name}.` };
    }

    await device.claimInterface(candidate.interfaceNumber);
    claimedInterface = candidate.interfaceNumber;

    const endpoints = candidate.alternate?.endpoints ?? candidate.alternates?.[0]?.endpoints ?? [];
    const outEp = endpoints.find((ep) => ep.direction === 'out');
    if (!outEp) {
      return { ok: false, reason: `No OUT endpoint found on ${info.name}.` };
    }

    const chunkSize = 512;
    for (let offset = 0; offset < bytes.length; offset += chunkSize) {
      const slice = bytes.slice(offset, offset + chunkSize);
      const res = await device.transferOut(outEp.endpointNumber, slice);
      if (res.status !== 'ok') {
        return { ok: false, reason: `USB transfer failed (${res.status}) on ${info.name}.` };
      }
    }

    return { ok: true };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return {
      ok: false,
      reason: `Cannot claim ${info.name} directly (${msg}). If Windows/macOS driver holds the USB port, use USB-Serial mode or OS printer selection.`,
    };
  } finally {
    try {
      if (claimedInterface !== null) {
        await device.releaseInterface(claimedInterface);
      }
    } catch {
      // Ignore cleanup errors
    }
    try {
      await device.close();
    } catch {
      // Ignore cleanup errors
    }
  }
}

async function writeViaSerial(
  info: PairedPrinterInfo,
  bytes: Uint8Array
): Promise<{ ok: boolean; reason?: string }> {
  const serial = getSerialApi();
  if (!serial) return { ok: false, reason: 'Web Serial unavailable.' };

  const ports = await serial.getPorts();
  const port =
    ports.find((p) => {
      const pi = p.getInfo();
      return (
        info.vendorId !== undefined &&
        pi.usbVendorId === info.vendorId &&
        pi.usbProductId === info.productId
      );
    }) ?? ports[0];

  if (!port) {
    return {
      ok: false,
      reason: `${info.name} serial port not found. Reconnect USB or re-pair in Settings.`,
    };
  }

  try {
    await port.open({ baudRate: info.baudRate ?? 9600 });
    const writer = port.writable?.getWriter();
    if (!writer) {
      return { ok: false, reason: `Serial port ${info.name} is not writable.` };
    }
    await writer.write(bytes);
    writer.releaseLock();
    return { ok: true };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return { ok: false, reason: `Serial write failed on ${info.name}: ${msg}` };
  } finally {
    try {
      await port.close();
    } catch {
      // Ignore close errors
    }
  }
}

export function saveWifiPrinter(params: {
  role: PrinterRole;
  shopId?: string | null;
  name?: string;
  ip: string;
  port: number;
  wifiMode: WifiPrintMode;
  bridgeUrl?: string;
}): { info?: PairedPrinterInfo; error?: string } {
  const cleanIp = params.ip.trim();
  if (!cleanIp) {
    return { error: 'Please enter the Wi-Fi printer IP address or hostname.' };
  }
  const safePort = Math.round(params.port);
  if (!Number.isFinite(safePort) || safePort < 1 || safePort > 65535) {
    return { error: 'Port must be between 1 and 65535 (usually 9100).' };
  }
  const cleanBridge = (params.bridgeUrl ?? '').trim() || DEFAULT_WIFI_BRIDGE_URL;
  const info: PairedPrinterInfo = {
    role: params.role,
    transport: 'wifi',
    name: params.name?.trim() || `Wi-Fi POS (${cleanIp}:${safePort})`,
    ip: cleanIp,
    port: safePort,
    wifiMode: params.wifiMode,
    bridgeUrl: cleanBridge,
    pairedAt: new Date().toISOString(),
  };
  savePairedPrinter(info, params.shopId);
  return { info };
}

function uint8ToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

async function writeViaWifi(
  info: PairedPrinterInfo,
  bytes: Uint8Array
): Promise<{ ok: boolean; reason?: string }> {
  const mode: WifiPrintMode = info.wifiMode ?? 'relay';

  // Inside the Desktop Electron app: connect directly to Wi-Fi/LAN thermal TCP port 9100
  if (isDesktopApp() && mode === 'relay' && info.ip && window.businessBuddyDesktop?.sendTcp) {
    try {
      const res = await window.businessBuddyDesktop.sendTcp({
        host: info.ip,
        port: info.port ?? 9100,
        dataBase64: uint8ToBase64(bytes),
      });
      if (res?.ok) return { ok: true };
      return { ok: false, reason: `Could not send data to ${info.ip}:${info.port ?? 9100}` };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return {
        ok: false,
        reason: `Wi-Fi printer ${info.ip}:${info.port ?? 9100} unreachable (${msg}).`,
      };
    }
  }

  // Inside the Android / iOS Capacitor app: connect straight to Wi-Fi thermal TCP port 9100 natively
  if (isNativeMobileApp() && mode === 'relay' && info.ip) {
    try {
      const res = await NativeTcpPrinter.send({
        host: info.ip,
        port: info.port ?? 9100,
        dataBase64: uint8ToBase64(bytes),
      });
      if (res?.ok) return { ok: true };
      return { ok: false, reason: `Could not send data to ${info.ip}:${info.port ?? 9100}` };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return {
        ok: false,
        reason: `Wi-Fi printer ${info.ip}:${info.port ?? 9100} unreachable (${msg}).`,
      };
    }
  }

  const targetUrl =
    mode === 'http'
      ? info.bridgeUrl?.trim() || `http://${info.ip}:${info.port ?? 9100}/`
      : info.bridgeUrl?.trim() || DEFAULT_WIFI_BRIDGE_URL;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);

  try {
    const res =
      mode === 'http'
        ? await fetch(targetUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/octet-stream' },
            body: new Blob([bytes.buffer as ArrayBuffer]),
            signal: controller.signal,
          })
        : await fetch(targetUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              role: info.role,
              ip: info.ip,
              port: info.port ?? 9100,
              dataBase64: uint8ToBase64(bytes),
            }),
            signal: controller.signal,
          });

    if (!res.ok) {
      return {
        ok: false,
        reason: `Wi-Fi printer responded with HTTP ${res.status}.`,
      };
    }
    return { ok: true };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return {
      ok: false,
      reason:
        mode === 'relay'
          ? `Cannot reach local Wi-Fi print relay at ${targetUrl} (${msg}). Start bb-wifi-print-relay.cjs on your POS laptop or use browser print.`
          : `Cannot reach Wi-Fi printer endpoint ${targetUrl} (${msg}).`,
    };
  } finally {
    clearTimeout(timer);
  }
}

export function downloadWifiPrintBridgeScript(): void {
  const script = `#!/usr/bin/env node
// Business Buddy POS — Local Wi-Fi ESC/POS TCP Print Relay
// Run: node bb-wifi-print-relay.cjs
// Listens on http://127.0.0.1:9101/print and forwards ESC/POS bytes to raw TCP port 9100 printers on your LAN.

const http = require('http');
const net = require('net');

const HOST = '127.0.0.1';
const PORT = 9101;

function sendTcp(ip, tcpPort, buf) {
  return new Promise((resolve, reject) => {
    const socket = net.createConnection({ host: ip, port: tcpPort }, () => {
      socket.end(buf, () => resolve());
    });
    socket.setTimeout(5000);
    socket.on('timeout', () => {
      socket.destroy();
      reject(new Error('Printer TCP connection timed out'));
    });
    socket.on('error', (err) => reject(err));
  });
}

const server = http.createServer((req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  if (req.method !== 'POST' || req.url !== '/print') {
    res.writeHead(404, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: false, error: 'Not found' }));
    return;
  }

  let body = '';
  req.on('data', (chunk) => {
    body += chunk;
    if (body.length > 1024 * 1024) req.destroy();
  });

  req.on('end', async () => {
    try {
      const payload = JSON.parse(body);
      const ip = String(payload.ip || '').trim();
      const tcpPort = Number(payload.port) || 9100;
      const buf = Buffer.from(String(payload.dataBase64 || ''), 'base64');
      if (!ip || buf.length === 0) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: false, error: 'Missing ip or dataBase64' }));
        return;
      }
      await sendTcp(ip, tcpPort, buf);
      console.log(\`Printed \${buf.length} bytes to \${payload.role || 'pos'} (\${ip}:\${tcpPort})\`);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true }));
    } catch (err) {
      res.writeHead(502, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: false, error: err && err.message ? err.message : 'Print failed' }));
    }
  });
});

server.listen(PORT, HOST, () => {
  console.log(\`Business Buddy Wi-Fi Print Relay listening on http://\${HOST}:\${PORT}/print\`);
});
`;
  const blob = new Blob([script], { type: 'text/javascript;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'bb-wifi-print-relay.cjs';
  link.click();
  URL.revokeObjectURL(url);
}

export async function sendEscPosToRole(
  role: PrinterRole,
  bytes: Uint8Array,
  shopId?: string | null
): Promise<{ ok: boolean; notPaired?: boolean; reason?: string }> {
  const info = getPairedPrinter(role, shopId);
  if (!info) {
    return { ok: false, notPaired: true, reason: 'Printer not paired.' };
  }
  if (info.transport === 'wifi') {
    return writeViaWifi(info, bytes);
  }
  if (info.transport === 'serial') {
    return writeViaSerial(info, bytes);
  }
  return writeViaUsb(info, bytes);
}

// =========================================================================
// ESC/POS Byte Builder (80mm / 48 chars per line)
// =========================================================================

const LINE_WIDTH = 48;

function asciiCurrency(symbol?: string | null): string {
  if (!symbol || symbol === '₹') return 'Rs.';
  if (symbol === '€') return 'EUR ';
  if (symbol === '£') return 'GBP ';
  return symbol;
}

function toAscii(text: string): string {
  return text
    .replace(/₹/g, 'Rs.')
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function padTwoCols(left: string, right: string, width = LINE_WIDTH): string {
  const l = toAscii(left);
  const r = toAscii(right);
  const spaces = Math.max(1, width - l.length - r.length);
  if (l.length + r.length + 1 > width) {
    const maxLeft = Math.max(1, width - r.length - 1);
    return `${l.slice(0, maxLeft)} ${r}`;
  }
  return `${l}${' '.repeat(spaces)}${r}`;
}

class EscPosBuilder {
  private chunks: number[] = [0x1b, 0x40]; // ESC @ initialize

  align(mode: 'left' | 'center' | 'right'): this {
    const n = mode === 'center' ? 1 : mode === 'right' ? 2 : 0;
    this.chunks.push(0x1b, 0x61, n);
    return this;
  }

  bold(on: boolean): this {
    this.chunks.push(0x1b, 0x45, on ? 1 : 0);
    return this;
  }

  size(scale: 'normal' | 'tall' | 'large'): this {
    const n = scale === 'large' ? 0x11 : scale === 'tall' ? 0x01 : 0x00;
    this.chunks.push(0x1d, 0x21, n);
    return this;
  }

  line(text = ''): this {
    const clean = text.replace(/₹/g, 'Rs.').replace(/[^\x20-\x7E]/g, ' ');
    for (let i = 0; i < clean.length; i++) {
      this.chunks.push(clean.charCodeAt(i));
    }
    this.chunks.push(0x0a);
    return this;
  }

  rule(char = '-'): this {
    return this.line(char.repeat(LINE_WIDTH));
  }

  feedAndCut(lines = 4): this {
    for (let i = 0; i < lines; i++) this.chunks.push(0x0a);
    this.chunks.push(0x1d, 0x56, 0x00); // GS V 0 full cut
    return this;
  }

  build(): Uint8Array {
    return new Uint8Array(this.chunks);
  }
}

export function buildTestEscPos(role: PrinterRole, shopName?: string | null): Uint8Array {
  const b = new EscPosBuilder();
  const title = role === 'kitchen' ? 'KITCHEN POS PRINTER TEST' : 'RECEPTION POS PRINTER TEST';
  b.align('center')
    .bold(true)
    .size('tall')
    .line(toAscii(shopName || 'Business Buddy POS'))
    .size('normal')
    .line(title)
    .bold(false)
    .rule('-')
    .align('left')
    .line(`Role: ${role.toUpperCase()}`)
    .line(
      role === 'kitchen'
        ? 'Prints: Dine-In KOT tickets'
        : 'Prints: Dine-In Bills + Pickup Bills & KOT'
    )
    .line(`Time: ${new Date().toLocaleString('en-IN')}`)
    .rule('-')
    .align('center')
    .line('Printer Connected & Ready')
    .feedAndCut(4);
  return b.build();
}

export function buildKotEscPos(params: {
  kotRef: string;
  dateTimeText: string;
  modeLabel: string;
  cleanCustomer: string;
  tableLabel: string;
  noteClean: string;
  items: Array<{ product_name: string; quantity: number }>;
}): Uint8Array {
  const b = new EscPosBuilder();
  b.align('center')
    .bold(true)
    .size('large')
    .line('KOT')
    .size('normal')
    .bold(false)
    .align('left')
    .line(padTwoCols(params.kotRef, params.dateTimeText))
    .rule('-');

  b.bold(true).line(`Order Type : ${params.modeLabel}`).bold(false);
  if (params.cleanCustomer) b.line(`Customer   : ${toAscii(params.cleanCustomer)}`);
  if (params.tableLabel) b.line(`Table No.  : ${toAscii(params.tableLabel)}`);
  if (params.noteClean) b.bold(true).line(`Note       : ${toAscii(params.noteClean)}`).bold(false);

  b.rule('-')
    .line('Sl  Item Name                               Qty.')
    .rule('-');

  params.items.forEach((item, idx) => {
    const sl = String(idx + 1).padEnd(4, ' ');
    const qty = String(item.quantity).padStart(4, ' ');
    const nameWidth = LINE_WIDTH - sl.length - qty.length - 1;
    const name = toAscii(item.product_name).slice(0, nameWidth).padEnd(nameWidth, ' ');
    b.line(`${sl}${name} ${qty}`);
  });

  b.rule('-')
    .align('right')
    .bold(true)
    .line(`Total Items : ${params.items.length}`)
    .bold(false)
    .align('left')
    .rule('-')
    .feedAndCut(4);

  return b.build();
}

export function buildReceiptEscPos(params: {
  shop: Shop | null;
  cfg: PosBillConfig;
  bill: Bill;
  items: BillItem[];
  displayName: string;
  datePart: string;
  timePart: string;
  orderTypeLabel: string;
  billNoDisplay: string;
  tokenDisplayText: string;
  resolvedNotes: string;
  duplicate?: boolean;
}): Uint8Array {
  const { shop, cfg, bill, items } = params;
  const cur = asciiCurrency(shop?.currency_symbol);
  const b = new EscPosBuilder();

  b.align('center').bold(true).size('tall').line(toAscii(shop?.name ?? 'My Shop')).size('normal');
  if (cfg.show_address && shop?.address) b.line(toAscii(shop.address));
  if (cfg.show_phone && shop?.phone) b.line(`Mob :${toAscii(shop.phone)}`);
  if (params.duplicate) b.line('[ DUPLICATE BILL ]');
  b.bold(false);

  if (cfg.show_customer_name) {
    b.align('left').rule('-').line(
      `Name: ${params.displayName !== 'Walk-in' ? toAscii(params.displayName) : ''}`
    );
  }

  b.align('left').rule('-');
  if (cfg.show_date_time || cfg.show_order_type) {
    b.line(
      padTwoCols(
        cfg.show_date_time ? `Date: ${params.datePart} ${params.timePart}` : '',
        cfg.show_order_type ? params.orderTypeLabel : ''
      )
    );
  }
  if (cfg.show_cashier || cfg.show_bill_no) {
    b.line(
      padTwoCols(
        cfg.show_cashier && cfg.cashier_name.trim() ? `Cashier: ${cfg.cashier_name}` : '',
        cfg.show_bill_no ? `Bill No.: ${params.billNoDisplay}` : ''
      )
    );
  }
  if (cfg.show_token_no) {
    b.bold(true).line(`Token No.: ${params.tokenDisplayText}`).bold(false);
  }

  b.rule('-').line('Item                        Qty   Price   Amount').rule('-');

  for (const it of items) {
    const qty = String(it.quantity).padStart(3, ' ');
    const price = it.unit_price.toFixed(2).padStart(7, ' ');
    const amt = it.line_total.toFixed(2).padStart(8, ' ');
    const nameWidth = LINE_WIDTH - qty.length - price.length - amt.length - 3;
    const name = toAscii(it.product_name).slice(0, nameWidth).padEnd(nameWidth, ' ');
    b.line(`${name} ${qty} ${price} ${amt}`);
  }

  const totalQty = items.reduce((sum, it) => sum + it.quantity, 0);
  b.rule('-').line(
    padTwoCols(
      cfg.show_total_qty ? `Total Qty: ${totalQty}` : '',
      `Sub Total  ${bill.subtotal.toFixed(2)}`
    )
  );

  if (cfg.show_tax_discount && bill.discount > 0) {
    b.line(padTwoCols('Discount', `-${cur} ${bill.discount.toFixed(2)}`));
  }
  if (cfg.show_tax_discount && bill.tax > 0) {
    b.line(padTwoCols(`Tax (${shop?.tax_rate ?? 5}%)`, `${cur} ${bill.tax.toFixed(2)}`));
  }

  b.rule('-')
    .align('center')
    .bold(true)
    .size('tall')
    .line(`Grand Total  ${cur} ${bill.total.toFixed(2)}`)
    .size('normal')
    .bold(false)
    .align('left')
    .rule('-');

  if (cfg.show_customer_notes && params.resolvedNotes) {
    b.line(`Customer Notes: ${toAscii(params.resolvedNotes)}`).rule('-');
  }

  b.align('center').bold(true);
  if (cfg.show_gst && shop?.gst_number) b.line(`GSTIN: ${toAscii(shop.gst_number)}`);
  if (cfg.show_fssai && shop?.fssai_number) b.line(`FSSAI NO ${toAscii(shop.fssai_number)}`);
  if (cfg.show_footer_message && cfg.footer_message.trim()) b.line(toAscii(cfg.footer_message));
  if (cfg.show_footer_message && cfg.footer_tagline.trim()) b.line(toAscii(cfg.footer_tagline));
  b.bold(false).feedAndCut(4);

  return b.build();
}

