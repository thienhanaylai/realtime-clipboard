/**
 * Transactional email for password reset codes.
 *
 * Resend is used when RESEND_API_KEY is set. SMTP (nodemailer) stays as a
 * fallback for self-hosted mail servers. With neither configured the app keeps
 * working: requests are accepted but no message is sent. Set MAIL_DEV_LOG=true
 * to print the code to the server log while developing locally.
 */

import nodemailer from 'nodemailer';

const RESEND_ENDPOINT = 'https://api.resend.com/emails';

export function createMailer({
  resendApiKey = '',
  resendFrom = '',
  endpoint = RESEND_ENDPOINT,
  host = '',
  port = 587,
  secure = false,
  user = '',
  pass = '',
  from = '',
  devLog = false,
  logger = console,
  fetchImpl = globalThis.fetch,
} = {}) {
  const apiKey = String(resendApiKey || '').trim();
  const smtpHost = String(host || '').trim();
  const provider = apiKey ? 'resend' : smtpHost ? 'smtp' : 'none';
  const enabled = provider !== 'none';
  const sender =
    String(resendFrom || '').trim() ||
    String(from || '').trim() ||
    String(user || '').trim() ||
    'no-reply@localhost';
  let transport = null;

  function getTransport() {
    if (!transport) {
      transport = nodemailer.createTransport({
        host: smtpHost,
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
      provider,
      resend: provider === 'resend',
      host: provider === 'smtp' ? smtpHost : '',
      port: provider === 'smtp' ? Number(port) || 587 : 0,
      secure: provider === 'smtp' ? Boolean(secure) : true,
      from: sender,
      devLog: Boolean(devLog),
    };
  }

  async function sendWithResend({ recipient, subject, text, html }) {
    if (typeof fetchImpl !== 'function') {
      throw new Error('Resend is not available: fetch is missing.');
    }

    const response = await fetchImpl(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: sender,
        to: [recipient],
        subject,
        text,
        html,
      }),
    });

    if (!response.ok) {
      let detail = '';
      try {
        const payload = await response.json();
        detail = payload?.message || payload?.error?.message || '';
      } catch {
        // The response body is optional; the status is enough to report.
      }
      throw new Error(`Resend responded with ${response.status}${detail ? `: ${detail}` : ''}`);
    }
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
    const subject = 'AnySync - Mã đặt lại mật khẩu';
    const text = [
      `Xin chào ${name},`,
      '',
      `Mã OTP đặt lại mật khẩu AnySync của bạn là: ${code}`,
      'Mã có hiệu lực trong 10 phút và chỉ dùng được một lần.',
      'Nếu bạn không yêu cầu đổi mật khẩu, hãy bỏ qua email này.',
    ].join('\n');
    const html = `
      <div style="font-family:Arial,sans-serif;line-height:1.6;color:#111">
        <p>Xin chào <strong>${escapeHtml(name)}</strong>,</p>
        <p>Mã OTP đặt lại mật khẩu AnySync của bạn là:</p>
        <p style="font-size:28px;font-weight:700;letter-spacing:6px">${code}</p>
        <p>Mã có hiệu lực trong <strong>10 phút</strong> và chỉ dùng được một lần.</p>
        <p>Nếu bạn không yêu cầu đổi mật khẩu, hãy bỏ qua email này.</p>
      </div>
    `;

    if (provider === 'resend') {
      await sendWithResend({ recipient, subject, text, html });
      return { sent: true, provider: 'resend' };
    }

    await getTransport().sendMail({
      from: sender,
      to: recipient,
      subject,
      text,
      html,
    });
    return { sent: true, provider: 'smtp' };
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
