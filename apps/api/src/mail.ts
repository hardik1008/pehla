import nodemailer from "nodemailer";
import { config } from "./config";
const mailer = config.SMTP_URL ? nodemailer.createTransport(config.SMTP_URL, { from: config.MAIL_FROM }) : null;
/** Without SMTP (development only) mail is skipped, and the same message still shows in the app. Sample people have no inbox. */
export async function sendMail(to: string, subject: string, text: string) { if (mailer && !/[@.]example$/.test(to)) await mailer.sendMail({ to, subject, text }); }
