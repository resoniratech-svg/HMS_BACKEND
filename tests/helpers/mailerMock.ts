// Shared mailer mock: no real SMTP in tests. Use with
//   jest.mock('../../src/utils/mailer', () => jest.requireActual('../helpers/mailerMock'));
export const sendMail = jest.fn().mockResolvedValue(true);
export const sendTemplatedEmail = jest.fn().mockResolvedValue(true);
export const isSmtpConfigured = jest.fn().mockResolvedValue(true);
export const testSmtpConnection = jest.fn().mockResolvedValue({ success: true });
