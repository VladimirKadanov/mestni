import nodemailer from 'nodemailer';
import { parseConnectionUrl } from 'nodemailer/lib/shared/index.js';
import type { FastifyBaseLogger } from 'fastify';
import type { Config } from '../config.js';

export interface Notice {
  subject: string;
  text: string;
}

export interface Mailer {
  sendSignInCode(to: string, code: string, locale: 'bg' | 'en'): Promise<void>;
  /** A plain-text message with CONTACT_EMAIL as Reply-To (moderation decisions). */
  sendNotice(to: string, notice: Notice): Promise<void>;
}

const texts = {
  bg: {
    subject: (code: string) => `${code} е вашият код за вход в Местни`,
    body: (code: string, minutes: number) =>
      `Вашият код за вход в Местни е: ${code}\n\nКодът е валиден ${minutes} минути. ` +
      `Ако не сте поискали вход, игнорирайте това писмо.`,
  },
  en: {
    subject: (code: string) => `${code} is your Mestni sign-in code`,
    body: (code: string, minutes: number) =>
      `Your Mestni sign-in code is: ${code}\n\nThe code is valid for ${minutes} minutes. ` +
      `If you didn't ask to sign in, you can ignore this email.`,
  },
};

export function createMailer(cfg: Config, log: FastifyBaseLogger, codeTtlMinutes: number): Mailer {
  if (cfg.EMAIL_TRANSPORT === 'console') {
    return {
      async sendSignInCode(to, code) {
        log.info({ to, code }, 'sign-in code (EMAIL_TRANSPORT=console, not sent)');
      },
      async sendNotice(to, notice) {
        log.info({ to, subject: notice.subject, text: notice.text }, 'notice (EMAIL_TRANSPORT=console, not sent)');
      },
    };
  }
  // Fail within seconds instead of holding a request while SMTP stalls.
  const transport = nodemailer.createTransport({
    ...parseConnectionUrl(cfg.SMTP_URL!),
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 10_000,
  });
  return {
    async sendSignInCode(to, code, locale) {
      const t = texts[locale];
      await transport.sendMail({
        from: cfg.EMAIL_FROM,
        to,
        subject: t.subject(code),
        text: t.body(code, codeTtlMinutes),
      });
    },
    async sendNotice(to, notice) {
      await transport.sendMail({
        from: cfg.EMAIL_FROM,
        replyTo: cfg.CONTACT_EMAIL,
        to,
        subject: notice.subject,
        text: notice.text,
      });
    },
  };
}
