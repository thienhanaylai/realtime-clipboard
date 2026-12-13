/**
 * SMTP mail delivery for password reset codes.
 *
 * Without SMTP_HOST the application keeps working: requests are accepted but
 * no message is sent. Set MAIL_DEV_LOG=true to print the code to the server
 * log while developing locally.
 */

import nodemailer from 'nodemailer';

export function createMailer({
  host = '',
  port = 587,
  secure = false,
  user = '',
  pass = '',
  from = '',
  devLog = false,
  logger = console,
} = {}) {
  const enabled = Boolean(String(host || '').trim());
  const sender = String(from || '').trim() || String(user || '').trim() || 'no-reply@localhost';
  let transport = null;

  function getTransport() {
    if (!transport) {
      transport = nodemailer.createTransport({
        host: String(host).trim(),
        port: Number(port) || 587,
        secure: Boolean(secure),
        auth: user ? { user: String(user), pass: String(pass) } : undefined,
      });
    }
    return transport;
  }

  function info() {
    return {
      enabled,
      host: enabled ? String(host).trim() : '',
      port: Number(port) || 587,
      secure: Boolean(secure),
      from: sender,
      devLog: Boolean(devLog),
    };
  }

  async function sendPasswordReset({ to, code, displayName = '' }) {
    const recipient = String(to || '').trim();
    if (!recipient) return { sent: false, reason: 'missing-recipient' };

    if (!enabled) {
      if (devLog) {
        logger.log(`[mail] OTP for ${recipient}: ${code}`);
        return { sent: false, devLogged: true };
      }
      return { sent: false, reason: 'not-configured' };
    }

    const name = String(displayName || '').trim() || recipient;
    await getTransport().sendMail({
      from: sender,
      to: recipient,
      subject: 'AnySync - Mã đặt lại mật khẩu',
      text: [
        `Xin chào ${name},`,
        '',
        `Mã OTP đặt lại mật khẩu AnySync của bạn là: ${code}`,
        'Mã có hiệu lực trong 10 phút và chỉ dùng được một lần.',
        'Nếu bạn không yêu cầu đổi mật khẩu, hãy bỏ qua email này.',
      ].join('\n'),
      html: `
        <div style="font-family:Arial,sans-serif;line-height:1.6;color:#111">
          <p>Xin chào <strong>${escapeHtml(name)}</strong>,</p>
          <p>Mã OTP đặt lại mật khẩu AnySync của bạn là:</p>
          <p style="font-size:28px;font-weight:700;letter-spacing:6px">${code}</p>
          <p>Mã có hiệu lực trong <strong>10 phút</strong> và chỉ dùng được một lần.</p>
          <p>Nếu bạn không yêu cầu đổi mật khẩu, hãy bỏ qua email này.</p>
        </div>
      `,
    });
    return { sent: true };
  }

  return { enabled, info, sendPasswordReset };
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
