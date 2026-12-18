/**
 * Transactional email for the auth flows, sent inline through the `send_email` binding.
 * The binding authenticates against the account, so no API key exists in this path.
 */

export interface EmailSender {
  // Injected so a test can supply a fake: the pool's binding does not implement `send()`.
  binding: SendEmail | undefined;
  from: string | undefined;
  replyTo?: string;
}

export function isEmailConfigured(
  sender: EmailSender
): sender is EmailSender & { binding: SendEmail; from: string } {
  return sender.binding !== undefined && sender.from !== undefined;
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

/** Throws on failure, so the auth flows' try/catch semantics carry over unchanged. */
export async function sendAuthEmail(options: {
  sender: EmailSender;
  to: string;
  subject: string;
  html: string;
  text: string;
}): Promise<string | undefined> {
  const { sender, to, subject, html, text } = options;
  if (!isEmailConfigured(sender)) {
    throw new Error(
      'email: no `send_email` binding and sender; see docs/deployment-guide.md#email'
    );
  }
  const result = await sender.binding.send({
    from: sender.from,
    to,
    subject,
    html,
    text,
    ...(sender.replyTo ? { replyTo: sender.replyTo } : {}),
  });
  return result?.messageId;
}
