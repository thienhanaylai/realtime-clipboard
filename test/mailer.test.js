import { expect } from 'chai';
import http from 'node:http';
import { createMailer } from '../lib/mailer.js';

describe('Resend mailer', function () {
  this.timeout(10000);

  let server;
  let endpoint;
  let received;
  let replyStatus = 200;
  let replyBody = { id: 'email_test' };

  before(async () => {
    server = http.createServer((req, res) => {
      let raw = '';
      req.on('data', (chunk) => { raw += chunk; });
      req.on('end', () => {
        received = {
          method: req.method,
          url: req.url,
          authorization: req.headers.authorization,
          contentType: req.headers['content-type'],
          body: JSON.parse(raw || '{}'),
        };
        res.writeHead(replyStatus, { 'content-type': 'application/json' });
        res.end(JSON.stringify(replyBody));
      });
    });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    endpoint = `http://127.0.0.1:${server.address().port}/emails`;
  });

  after(async () => {
    await new Promise((resolve) => server.close(resolve));
  });

  it('sends the OTP through the Resend HTTP API', async () => {
    replyStatus = 200;
    replyBody = { id: 'email_test' };
    const mailer = createMailer({
      resendApiKey: 're_test_key',
      resendFrom: 'AnySync <no-reply@example.com>',
      endpoint,
    });

    expect(mailer.info()).to.include({
      enabled: true,
      provider: 'resend',
      from: 'AnySync <no-reply@example.com>',
    });

    const result = await mailer.sendPasswordReset({
      to: 'user@example.com',
      code: '123456',
      displayName: 'Người dùng',
    });

    expect(result).to.deep.equal({ sent: true, provider: 'resend' });
    expect(received.method).to.equal('POST');
    expect(received.url).to.equal('/emails');
    expect(received.authorization).to.equal('Bearer re_test_key');
    expect(received.contentType).to.equal('application/json');
    expect(received.body.from).to.equal('AnySync <no-reply@example.com>');
    expect(received.body.to).to.deep.equal(['user@example.com']);
    expect(received.body.subject).to.contain('AnySync');
    expect(received.body.text).to.contain('123456');
    expect(received.body.html).to.contain('123456');
    expect(received.body.html).to.contain('Người dùng');
  });

  it('reports a Resend API error without leaking the key', async () => {
    replyStatus = 422;
    replyBody = { message: 'Invalid from address' };
    const mailer = createMailer({
      resendApiKey: 're_secret_key',
      resendFrom: 'AnySync <no-reply@example.com>',
      endpoint,
    });

    let error;
    try {
      await mailer.sendPasswordReset({ to: 'user@example.com', code: '654321' });
    } catch (caught) {
      error = caught;
    }

    expect(error).to.be.instanceOf(Error);
    expect(error.message).to.contain('422');
    expect(error.message).to.contain('Invalid from address');
    expect(error.message).not.to.contain('re_secret_key');
  });
});
