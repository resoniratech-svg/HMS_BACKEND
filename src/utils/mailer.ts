import nodemailer, { Transporter } from 'nodemailer';
import { prisma } from '../db/prisma';
import { decryptSecret, isEncrypted } from './crypto';
import { logger } from './logger';
import { renderTemplate } from './templateRenderer';

interface SmtpConfig {
  host: string;
  port: number;
  secure: boolean;
  user: string;
  password: string;
  fromName: string;
  fromEmail: string;
  replyTo?: string;
  enabled: boolean;
}

async function getSmtpConfig(): Promise<SmtpConfig | null> {
  try {
    const setting = await prisma.platformSetting.findUnique({ where: { key: 'smtp' } });
    if (!setting) return null;
    const v = setting.value as Record<string, unknown>;
    if (!v.enabled) return null;
    const password = typeof v.password === 'string' && isEncrypted(v.password)
      ? decryptSecret(v.password)
      : String(v.password ?? '');
    return {
      host: String(v.host ?? ''),
      port: Number(v.port ?? 587),
      secure: Boolean(v.secure),
      user: String(v.user ?? ''),
      password,
      fromName: String(v.from_name ?? 'HMS Platform'),
      fromEmail: String(v.from_email ?? ''),
      replyTo: v.reply_to ? String(v.reply_to) : undefined,
      enabled: Boolean(v.enabled),
    };
  } catch (err) {
    logger.error({ err }, 'Failed to load SMTP config');
    return null;
  }
}

function createTransporter(cfg: SmtpConfig): Transporter {
  return nodemailer.createTransport({
    host: cfg.host,
    port: cfg.port,
    secure: cfg.secure,
    auth: { user: cfg.user, pass: cfg.password },
  });
}

export interface SendMailOptions {
  to: string;
  subject: string;
  html: string;
  text?: string;
  attachments?: Array<{ filename: string; content: Buffer | string; contentType?: string }>;
}

export async function sendMail(options: SendMailOptions): Promise<boolean> {
  const cfg = await getSmtpConfig();
  if (!cfg) {
    logger.warn('SMTP not configured or disabled; email not sent');
    return false;
  }
  const transporter = createTransporter(cfg);
  try {
    await transporter.sendMail({
      from: `"${cfg.fromName}" <${cfg.fromEmail}>`,
      replyTo: cfg.replyTo,
      to: options.to,
      subject: options.subject,
      html: options.html,
      text: options.text,
      attachments: options.attachments,
    });
    logger.info({ to: options.to, subject: options.subject }, 'Email sent');
    return true;
  } catch (err) {
    logger.error({ err, to: options.to }, 'Failed to send email');
    return false;
  }
}

// Send email using a stored template
export async function sendTemplatedEmail(
  templateCode: string,
  to: string,
  variables: Record<string, string>,
  attachments?: SendMailOptions['attachments'],
): Promise<boolean> {
  const template = await prisma.template.findFirst({ where: { code: templateCode, hospitalId: null } });
  if (!template || template.type !== 'email') {
    logger.error({ templateCode }, 'Email template not found');
    return false;
  }
  const subject = renderTemplate(template.subject ?? '', variables);
  const html = renderTemplate(template.body, variables, { escape: true });
  return sendMail({ to, subject, html, attachments });
}

// Test SMTP connection
export async function testSmtpConnection(config: Partial<SmtpConfig> & { to: string }): Promise<{ success: boolean; error?: string }> {
  try {
    const transporter = nodemailer.createTransport({
      host: config.host,
      port: config.port ?? 587,
      secure: config.secure ?? false,
      auth: { user: config.user, pass: config.password },
    });
    await transporter.verify();
    await transporter.sendMail({
      from: `"${config.fromName ?? 'HMS'}" <${config.fromEmail ?? config.user}>`,
      to: config.to,
      subject: 'HMS SMTP Test',
      text: 'SMTP configuration test successful.',
    });
    return { success: true };
  } catch (err: unknown) {
    return { success: false, error: err instanceof Error ? err.message : String(err) };
  }
}

// True only when SMTP is enabled and a test email has succeeded since the connection
// details were last changed (spec 11.1 / 15.2 rule 1)
export async function isSmtpConfigured(): Promise<boolean> {
  const cfg = await getSmtpConfig();
  if (!cfg || !cfg.host || !cfg.user) return false;
  const setting = await prisma.platformSetting.findUnique({ where: { key: 'smtp' } });
  return Boolean((setting?.value as Record<string, unknown> | null)?.last_tested);
}
