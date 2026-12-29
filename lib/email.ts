import "server-only";
import { createTransport } from "nodemailer";
import { ROLE_NAME, type Role } from "./roles";
import { SETUP_DAYS } from "./setup";

/** "off" means that no mailbox is set up yet. */
export type Emailed = "sent" | "failed" | "off";

const escape = (text: string) => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** Vercel gives the address of the live app. */
const site = () => {
  const host = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  return host ? `https://${host}` : "http://localhost:3000";
};

export const emailReady = () => !!process.env.EMAIL_USER && !!process.env.EMAIL_PASSWORD;

/** Sends someone the link to set their password, for a new account or because they need another link. */
export async function emailSetupLink(user: { id: string; email: string; name: string; role: Role }, token: string, sender: string, isNew: boolean): Promise<Emailed> {
  const { EMAIL_USER, EMAIL_PASSWORD, EMAIL_FROM, EMAIL_HOST = "smtp.gmail.com", EMAIL_PORT = "465" } = process.env;
  if (!EMAIL_USER || !EMAIL_PASSWORD) return "off";
  const link = `${site()}/welcome?u=${user.id}&t=${token}`, role = ROLE_NAME[user.role], who = sender || "Your HR";
  const intro = isNew ? `${who} created an account for you in FG Human Resource. Set your password to start using it.`
    : `${who} sent you a new link to set your password for FG Human Resource.`;
  const about = `The link works once, for ${SETUP_DAYS} days. After that, sign in at ${site()}/login with your email and password.`;
  const ignore = "Don't forward this email, because the link opens your account. If you did not expect it, you can ignore it.";
  try {
    await createTransport({
      host: EMAIL_HOST, port: Number(EMAIL_PORT), secure: EMAIL_PORT === "465", requireTLS: EMAIL_PORT === "587",
      auth: { user: EMAIL_USER, pass: EMAIL_PASSWORD },
      connectionTimeout: 8000, greetingTimeout: 8000, socketTimeout: 10000,
    }).sendMail({
      from: { name: "FG Human Resource", address: EMAIL_FROM || EMAIL_USER },
      to: { name: user.name, address: user.email },
      subject: isNew ? "Your FG Human Resource account" : "Set your FG Human Resource password",
      text: `Hello ${user.name},\n\n${intro}\n\nRole: ${role}\nEmail for signing in: ${user.email}\nSet your password: ${link}\n\n${about}\n\n${ignore}\n`,
      html: `<!doctype html><html lang="en"><body style="margin:0;padding:24px;background:#f3f6f4;font-family:Arial,sans-serif;font-size:16px;line-height:1.5;color:#1c2420">
<div style="max-width:520px;margin:0 auto;background:#fff;border:1px solid #d9e0dc;border-radius:10px;overflow:hidden">
<div style="background:#17532f;color:#fff;padding:16px 24px;font-weight:bold">FG Human Resource</div>
<div style="padding:24px">
<p style="margin-top:0">Hello ${escape(user.name)},</p>
<p>${escape(intro)}</p>
<table role="presentation" style="border-collapse:collapse">
<tr><td style="padding:4px 16px 4px 0;color:#55635b">Role</td><td><strong>${role}</strong></td></tr>
<tr><td style="padding:4px 16px 4px 0;color:#55635b">Email for signing in</td><td><strong>${escape(user.email)}</strong></td></tr>
</table>
<p style="margin:24px 0"><a href="${escape(link)}" style="background:#17532f;color:#fff;padding:12px 24px;border-radius:8px;text-decoration:none;font-weight:bold;display:inline-block">Set your password</a></p>
<p>${escape(about)}</p>
<p style="margin-bottom:0;font-size:14px;color:#55635b">${escape(ignore)}</p>
</div></div></body></html>`,
    });
    return "sent";
  } catch (error) {
    // Only the code: the message can hold the address.
    console.error("emailSetupLink", (error as { code?: string }).code ?? "unknown");
    return "failed";
  }
}
