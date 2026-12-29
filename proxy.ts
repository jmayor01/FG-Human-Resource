import { createServerClient } from "@supabase/ssr";
import { FORGET_COOKIE, keepFor } from "@/lib/remember";
import { NextResponse, type NextRequest } from "next/server";

/** Keeps the login session fresh. Access itself is checked by requireStaff() and the database. */
export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: (list, headers) => {
          list.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          const forget = request.cookies.has(FORGET_COOKIE);
          list.forEach(({ name, value, options }) => response.cookies.set(name, value, keepFor(value, options, forget)));
          Object.entries(headers ?? {}).forEach(([k, v]) => response.headers.set(k, v));
        },
      },
    },
  );
  // Checks the login here instead of asking Supabase, because this runs on every request.
  await supabase.auth.getClaims();
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|face/|icon.svg|manifest.webmanifest).*)"],
};
