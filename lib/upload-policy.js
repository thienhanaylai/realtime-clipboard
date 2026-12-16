import fs from 'node:fs';
import path from 'node:path';
import net from 'node:net';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { once } from 'node:events';
import sanitizeFilename from 'sanitize-filename';

export const MAX_UPLOAD = 256 * 1024 * 1024;
const signatures = {
  png: '89504e470d0a1a0a', jpg: 'ffd8ff', jpeg: 'ffd8ff', gif: '47494638',
  pdf: '255044462d', docx: '504b0304', xlsx: '504b0304', pptx: '504b0304',
  zip: '504b0304', webm: '1a45dfa3', webp: '52494646',
};
const allowed = new Set([...Object.keys(signatures), 'mp4', 'mp3', 'txt', 'md', 'csv', 'json', 'log', 'bin']);

export class UploadError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export const formats = [...allowed].sort();
export const defaults = { guestMB: 50, memberMB: 256, maxFiles: 20, extensions: formats };

export function parsePolicy(input) {
  const guestMB = Number(input.guestMB);
  const memberMB = Number(input.memberMB);
  const maxFiles = Number(input.maxFiles);
  const extensions = formats.filter(ext => input[`ext_${ext}`] === 'on');
  if (![guestMB, memberMB, maxFiles].every(n => Number.isInteger(n) && n >= 1) ||
      guestMB > 50 || memberMB > 256 || guestMB > memberMB || maxFiles > 20) {
    throw new UploadError(400, 'Giới hạn không hợp lệ. Dung lượng cho khách không được vượt quá tài khoản.');
  }
  if (!extensions.length) throw new UploadError(400, 'Hãy chọn ít nhất một định dạng tệp.');
  return { guestMB, memberMB, maxFiles, extensions };
}

export function allowedName(name, extensions = formats) {
  return typeof name === 'string' && name === sanitizeFilename(name) && !name.startsWith('.') &&
    !/[\u202a-\u202e\u2066-\u2069]/u.test(name) && extensions.includes(path.extname(name).slice(1).toLowerCase());
}

const usesClam = () => Boolean(process.env.CLAMAV_HOST) || process.platform !== 'win32';
const defenderPath = () => path.join(process.env.ProgramFiles, 'Windows Defender', 'MpCmdRun.exe');
let lastReady = false;
function scannerUnavailable() {
  return !lastReady && process.uptime() < 180 && usesClam()
    ? 'Trình quét virus chưa sẵn sàng, có thể đang khởi động. Vui lòng thử lại sau.'
    : 'Không thể kết nối trình quét virus. Vui lòng thử lại sau.';
}

export async function scannerStatus() {
  if (!usesClam()) return { name: 'Microsoft Defender', message: fs.existsSync(defenderPath()) ? 'Đã cài đặt' : 'Không tìm thấy trình quét' };
  const socket = net.createConnection({ host: process.env.CLAMAV_HOST || '127.0.0.1', port: Number(process.env.CLAMAV_PORT || 3310) });
  const timer = setTimeout(() => socket.destroy(), 1500);
  try {
    socket.write('zPING\0');
    let reply = '';
    for await (const chunk of socket) {
      reply += chunk.toString();
      if (reply.length >= 5) break;
    }
    if (reply === 'PONG\0') {
      lastReady = true;
      return { name: 'ClamAV', message: 'Sẵn sàng' };
    }
  } catch { /* report status below */ }
  finally { clearTimeout(timer); socket.destroy(); }
  return { name: 'ClamAV', message: scannerUnavailable() };
}

// Clamd INSTREAM keeps the scanner isolated from the application's data volume.
async function scanStream(file, host, port) {
  const socket = net.createConnection({ host, port });
  const input = fs.createReadStream(file);
  const timer = setTimeout(() => socket.destroy(new Error('Scan timeout')), 120000);
  try {
    const reply = new Promise((resolve, reject) => {
      let text = '';
      socket.on('error', reject);
      socket.on('close', () => reject(new Error('Scanner disconnected')));
      socket.on('data', data => {
        text += data.toString();
        if (text.length > 4096) reject(new Error('Invalid scan response'));
        else if (text.endsWith('\0')) resolve(text);
      });
    });
    const send = async () => {
      socket.write('zINSTREAM\0');
      for await (const chunk of input) {
        const length = Buffer.alloc(4);
        length.writeUInt32BE(chunk.length);
        socket.write(length);
        if (!socket.write(chunk)) await once(socket, 'drain');
      }
      socket.write(Buffer.alloc(4));
    };
    const [result] = await Promise.all([reply, send()]);
    lastReady = true;
    if (result.endsWith(' FOUND\0')) throw new UploadError(422, 'Tệp bị từ chối bởi trình quét virus.');
    if (result !== 'stream: OK\0') throw new Error('Scan incomplete');
  } finally {
    clearTimeout(timer);
    input.destroy();
    socket.destroy();
  }
}

export async function inspectFile(file, name, limit = MAX_UPLOAD) {
  if (!allowedName(name)) throw new UploadError(415, 'Tên hoặc định dạng tệp không được hỗ trợ.');
  const handle = await fs.promises.open(file, 'r');
  try {
    if ((await handle.stat()).size > limit) throw new UploadError(413, 'Tệp vượt quá giới hạn dung lượng.');
    const buffer = Buffer.alloc(16);
    const { bytesRead } = await handle.read(buffer);
    const head = buffer.subarray(0, bytesRead);
    const ext = path.extname(name).slice(1).toLowerCase();
    if ((signatures[ext] && !head.toString('hex').startsWith(signatures[ext])) ||
        (ext === 'webp' && head.toString('latin1', 8, 12) !== 'WEBP') ||
        (ext === 'mp4' && head.toString('latin1', 4, 8) !== 'ftyp')) {
      throw new UploadError(415, 'Nội dung không khớp định dạng tệp.');
    }
  } finally {
    await handle.close();
  }

  try {
    if (usesClam()) {
      await scanStream(file, process.env.CLAMAV_HOST || '127.0.0.1', Number(process.env.CLAMAV_PORT || 3310));
    } else {
      const defender = defenderPath();
      await promisify(execFile)(defender, ['-Scan', '-ScanType', '3', '-File', path.resolve(file), '-DisableRemediation'],
        { timeout: 120000, windowsHide: true });
    }
  } catch (error) {
    if (error instanceof UploadError) throw error;
    if (/threats? found:\s*[1-9]|found \d+ threats?\b/i.test(error.stdout || '')) {
      throw new UploadError(422, 'Tệp bị trình quét virus từ chối.');
    }
    if (['ECONNREFUSED', 'ENOTFOUND', 'EAI_AGAIN', 'EHOSTUNREACH', 'ENOENT'].includes(error.code)) {
      throw new UploadError(503, scannerUnavailable());
    }
    throw new UploadError(503, 'Trình quét virus không hoàn tất kiểm tra. Vui lòng thử lại sau.');
  }
}
