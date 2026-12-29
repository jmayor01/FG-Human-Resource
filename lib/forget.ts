import "server-only";
import { cookies } from "next/headers";
import { FORGET_COOKIE } from "./remember";

/** Makes the sign-in that follows end when the browser closes. */
export const forgetAfterClosing = async () => {
  (await cookies()).set(FORGET_COOKIE, "1", { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/" });
};
