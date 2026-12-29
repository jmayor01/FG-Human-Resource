import "server-only";
import { createTransport } from "nodemailer";
import { ROLE_NAME, type Role } from "./roles";

/** "off" means that no mailbox is set up yet. */
export type Emailed = "sent" | "failed" | "off";

const escape = (text: string) => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** Vercel gives the address of the live app. */
const site = () => {
  const host = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  return host ? `https://${host}` : "http://localhost:3000";
};

/**
 * Tells a new user about their account. The temporary password is never in it, because
 * a mailbox can be read by others and keeps old messages.
 */
export async function emailNewUser(user: { email: string; name: string; role: Role }, createdBy: string): Promise<Emailed> {
  const { EMAIL_USER, EMAIL_PASSWORD, EMAIL_FROM, EMAIL_HOST = "smtp.gmail.com", EMAIL_PORT = "465" } = process.env;
  if (!EMAIL_USER || !EMAIL_PASSWORD) return "off";
  const link = `${site()}/login`, role = ROLE_NAME[user.role], who = createdBy || "Your HR";
  const intro = `${who} created an account for you in FG Human Resource.`;
  const password = `${who} will give you a temporary password. You choose your own password when you first sign in.`;
  const ignore = "If you did not expect this email, you can ignore it. Never share your password with anyone.";
  try {
    await createTransport({
      host: EMAIL_HOST, port: Number(EMAIL_PORT), secure: EMAIL_PORT === "465", requireTLS: EMAIL_PORT === "587",
      auth: { user: EMAIL_USER, pass: EMAIL_PASSWORD },
      connectionTimeout: 8000, greetingTimeout: 8000, socketTimeout: 10000,
    }).sendMail({
      from: { name: "FG Human Resource", address: EMAIL_FROM || EMAIL_USER },
      to: { name: user.name, address: user.email },
      subject: "Your FG Human Resource account",
      text: `Hello ${user.name},\n\n${intro}\n\nRole: ${role}\nEmail for signing in: ${user.email}\nSign in: ${link}\n\n${password}\n\n${ignore}\n`,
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
<p style="margin:24px 0"><a href="${link}" style="background:#17532f;color:#fff;padding:12px 24px;border-radius:8px;text-decoration:none;font-weight:bold;display:inline-block">Sign in</a></p>
<p>${escape(password)}</p>
<p style="margin-bottom:0;font-size:14px;color:#55635b">${ignore}</p>
</div></div></body></html>`,
    });
    return "sent";
  } catch (error) {
    // Only the code: the message can hold the address.
    console.error("emailNewUser", (error as { code?: string }).code ?? "unknown");
    return "failed";
  }
}
