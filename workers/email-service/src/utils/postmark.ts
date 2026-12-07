import type { Environment, EmailResponse } from '../types/email';

export function createPostmarkClient(env: Environment) {
  if (!env.POSTMARK_SERVER_TOKEN) {
    throw new Error('POSTMARK_SERVER_TOKEN is required');
  }

  return {
    async sendEmail(
      to: string,
      subject: string,
      htmlContent: string,
      textContent: string,
      options: { tag: string; replyTo?: string }
    ): Promise<EmailResponse> {
      try {
        const response = await fetch('https://api.postmarkapp.com/email', {
          method: 'POST',
          headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json',
            'X-Postmark-Server-Token': env.POSTMARK_SERVER_TOKEN,
          },
          body: JSON.stringify({
            From: '4Tparts B2B <noreply@4tparts.com>',
            ReplyTo: options.replyTo || 'support@4tparts.com',
            To: to,
            Subject: subject,
            HtmlBody: htmlContent,
            TextBody: textContent,
            MessageStream: 'outbound',
            Tag: options.tag,
            Metadata: { platform: 'b2b' },
            Headers: [{ Name: 'X-Entity-Ref-ID', Value: crypto.randomUUID() }],
          }),
        });
        const result = await response.json() as { ErrorCode?: number; MessageID?: string };
        if (!response.ok || result?.ErrorCode !== 0 || !result.MessageID) {
          return { success: false, error: `Postmark HTTP ${response.status}, code ${result?.ErrorCode ?? 'unknown'}` };
        }
        return { success: true, messageId: result.MessageID };
      } catch (error) {
        return { success: false, error: error instanceof Error ? error.message : 'Postmark request failed' };
      }
    },
  };
}
