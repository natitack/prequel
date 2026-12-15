/**
 * The auth-email transport (Cloudflare Email Sending `send_email` binding). The failure paths
 * and the Reply-To mapping are covered here directly: the auth flows that call it swallow errors,
 * and these messages are the only thing standing between a user and their account.
 */

import { describe, it, expect, vi } from 'vitest';
import { sendAuthEmail, escapeHtml, type EmailSender } from '../src/email.js';

/** A fake `send_email` binding that records what it was handed. */
function fakeBinding(impl?: () => Promise<{ messageId: string }>) {
  const sent: Array<Record<string, unknown>> = [];
  const send = vi.fn(async (message: Record<string, unknown>) => {
    sent.push(message);
    return impl ? await impl() : { messageId: 'msg-1' };
  });
  return { sent, binding: { send } as unknown as SendEmail };
}

function sender(overrides: Partial<EmailSender> = {}): EmailSender {
  const { binding } = fakeBinding();
  return { binding, from: 'noreply@example.com', ...overrides };
}

describe('sendAuthEmail', () => {
  it('maps every field onto the binding builder', async () => {
    const { sent, binding } = fakeBinding();
    await sendAuthEmail({
      sender: { binding, from: 'noreply@example.com' },
      to: 'user@example.com',
      subject: 'Sign in',
      html: '<a href="https://x.test/v">link</a>',
      text: 'link: https://x.test/v',
    });

    expect(sent).toHaveLength(1);
    expect(sent[0]).toEqual({
      from: 'noreply@example.com',
      to: 'user@example.com',
      subject: 'Sign in',
      html: '<a href="https://x.test/v">link</a>',
      text: 'link: https://x.test/v',
    });
  });

  it('always sends a plain-text part alongside the HTML (deliverability)', async () => {
    const { sent, binding } = fakeBinding();
    await sendAuthEmail({
      sender: { binding, from: 'noreply@example.com' },
      to: 'user@example.com',
      subject: 's',
      html: '<p>h</p>',
      text: 'h',
    });
    expect(sent[0].text).toBe('h');
    expect(sent[0].html).toBe('<p>h</p>');
  });

  it('includes replyTo, in camelCase, when the sender has one', async () => {
    const { sent, binding } = fakeBinding();
    await sendAuthEmail({
      sender: { binding, from: 'noreply@example.com', replyTo: 'support@example.com' },
      to: 'user@example.com',
      subject: 's',
      html: 'h',
      text: 'h',
    });
    expect(sent[0].replyTo).toBe('support@example.com');
    expect(sent[0]).not.toHaveProperty('reply_to');
  });

  it('omits replyTo entirely when the sender has none', async () => {
    const { sent, binding } = fakeBinding();
    await sendAuthEmail({
      sender: { binding, from: 'noreply@example.com' },
      to: 'user@example.com',
      subject: 's',
      html: 'h',
      text: 'h',
    });
    expect(sent[0]).not.toHaveProperty('replyTo');
  });

  it('returns the provider messageId (the Activity-log join key)', async () => {
    const { binding } = fakeBinding(() => Promise.resolve({ messageId: 'abc@example.com' }));
    const id = await sendAuthEmail({
      sender: { binding, from: 'noreply@example.com' },
      to: 'user@example.com',
      subject: 's',
      html: 'h',
      text: 'h',
    });
    expect(id).toBe('abc@example.com');
  });

  it('tolerates a runtime that returns nothing — traceability is not correctness', async () => {
    // The test pool's miniflare creates the binding but does not implement the
    // outbound builder: its send() resolves to undefined. Losing the message id
    // must not turn a delivered email into a thrown error.
    const send = vi.fn(() => Promise.resolve(undefined));
    const id = await sendAuthEmail({
      sender: { binding: { send } as unknown as SendEmail, from: 'noreply@example.com' },
      to: 'user@example.com',
      subject: 's',
      html: 'h',
      text: 'h',
    });
    expect(id).toBeUndefined();
    expect(send).toHaveBeenCalledOnce();
  });

  it.each([
    ['no binding', { binding: undefined, from: 'noreply@example.com' }],
    ['no sender address', { binding: fakeBinding().binding, from: undefined }],
  ])('throws, naming the setup doc, when the deploy has %s', async (_label, partial) => {
    await expect(
      sendAuthEmail({
        sender: partial as EmailSender,
        to: 'user@example.com',
        subject: 's',
        html: 'h',
        text: 'h',
      })
    ).rejects.toThrow(/send_email.*deployment-guide\.md#email/);
  });

  it('propagates a binding rejection so the auth flow can surface it', async () => {
    const err = Object.assign(new Error('sender not verified'), {
      code: 'E_SENDER_NOT_VERIFIED',
    });
    const send = vi.fn(() => Promise.reject(err));
    await expect(
      sendAuthEmail({
        sender: { binding: { send } as unknown as SendEmail, from: 'nope@example.com' },
        to: 'user@example.com',
        subject: 's',
        html: 'h',
        text: 'h',
      })
    ).rejects.toThrow('sender not verified');
  });

  it('does not swallow a suppressed-recipient rejection', async () => {
    const send = vi.fn(() =>
      Promise.reject(Object.assign(new Error('suppressed'), { code: 'E_RECIPIENT_SUPPRESSED' }))
    );
    await expect(
      sendAuthEmail({
        sender: { binding: { send } as unknown as SendEmail, from: 'noreply@example.com' },
        to: 'bounced@example.com',
        subject: 's',
        html: 'h',
        text: 'h',
      })
    ).rejects.toThrow('suppressed');
  });

  it('sends from the per-product address the sender carries', async () => {
    const { sent, binding } = fakeBinding();
    await sendAuthEmail({
      sender: { binding, from: 'notes@other-domain.test' },
      to: 'user@example.com',
      subject: 's',
      html: 'h',
      text: 'h',
    });
    expect(sent[0].from).toBe('notes@other-domain.test');
  });
});

describe('escapeHtml', () => {
  it('escapes the four characters that break out of an attribute or body', () => {
    expect(escapeHtml('<a href="x">&</a>')).toBe('&lt;a href=&quot;x&quot;&gt;&amp;&lt;/a&gt;');
  });

  it('escapes & first so existing entities are not double-broken', () => {
    expect(escapeHtml('&lt;')).toBe('&amp;lt;');
  });

  it('leaves ordinary text untouched', () => {
    expect(escapeHtml('https://example.com/v?token=abc123')).toBe(
      'https://example.com/v?token=abc123'
    );
  });
});

// `sender()` exists for readability in future cases; assert it builds a valid
// shape so it is not dead weight.
describe('test helper', () => {
  it('builds a sender with a binding and a From', () => {
    const s = sender();
    expect(s.from).toBe('noreply@example.com');
    expect(typeof (s.binding as unknown as { send: unknown }).send).toBe('function');
  });
});
