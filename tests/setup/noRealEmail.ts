// Every test file: nodemailer never opens a real SMTP connection. The seed copies real SMTP credentials into the
// test database, and suites without tests/helpers/mailerMock would otherwise send real email.
jest.mock('nodemailer', () => {
  const transport = {
    sendMail: jest.fn().mockResolvedValue({ messageId: 'test-message', accepted: [], rejected: [] }),
    verify: jest.fn().mockResolvedValue(true),
    close: jest.fn(),
  };
  const nodemailer = { createTransport: jest.fn(() => transport) };
  return { __esModule: true, default: nodemailer, ...nodemailer };
});
