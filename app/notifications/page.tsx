// NOTIFY-CENTER-v2: the member's notification inbox. Private: proxy.ts sends signed-out visitors to sign-in (lib/privateRoutes.ts), and the
// data it shows comes from /api/me/notifications, which decides on the server what each member may see.
import type { Metadata } from "next";
import NotificationInbox from "@/components/notifications/NotificationInbox";

export const metadata: Metadata = { title: "Notifications", robots: { index: false, follow: false } };

export default function NotificationsPage() {
  return (
    <main className="mx-auto max-w-3xl px-4 py-8 sm:px-6">
      <NotificationInbox />
    </main>
  );
}
