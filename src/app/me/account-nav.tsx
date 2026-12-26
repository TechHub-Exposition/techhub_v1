import { messages } from "@/lib/messages/en";
import { isCurrentUserAdmin } from "@/modules/identity";
import { Subnav } from "../subnav";

/** The account area's tabs, the same on every /me section. Reads the session: dynamic pages only. */
export async function AccountNav() {
  const isAdmin = await isCurrentUserAdmin();
  return (
    <Subnav
      label={messages.me.title}
      items={[
        { href: "/me", label: messages.me.profileTab, exact: true },
        { href: "/me/saved", label: messages.me.saved },
        { href: "/me/submissions", label: messages.me.mySubmissions },
        { href: "/me/pages", label: messages.me.myPages },
        { href: "/me/notifications", label: messages.me.notifications },
        { href: "/me/organiser", label: messages.me.organiser },
        ...(isAdmin ? [{ href: "/admin", label: messages.admin.navTitle, testId: "admin-link" }] : []),
      ]}
    />
  );
}
