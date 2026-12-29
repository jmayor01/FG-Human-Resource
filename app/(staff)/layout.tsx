import { Shell } from "@/components/Shell";
import { requireStaff } from "@/lib/supabase";

/** Only draws the menu. Every page checks access itself, because a layout doesn't run again on each tap. */
export default async function StaffLayout({ children }: { children: React.ReactNode }) {
  const { staff } = await requireStaff({ allowTemporaryPassword: true });
  return <Shell staff={staff}>{children}</Shell>;
}
