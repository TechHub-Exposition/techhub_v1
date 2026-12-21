/**
 * notifications: in-app notification centre (phase 2, SRS 3.22, #199). Public API of the module.
 * Other modules and src/app import ONLY from "@/modules/notifications".
 */
export { NotificationBell } from "./notification-bell";
export { NotificationsNavItem } from "./notifications-nav-item";
export { UnreadCountProvider } from "./unread-count-provider";
export { NotificationsList } from "./notifications-list";
export { NotifyAboutCard } from "./notify-about-card";
export {
  getNotifyRemindersPref,
  getUnreadCount,
  listNotifications,
  markShownRead,
  NOTIFICATION_FILTERS,
  type NotificationFilter,
  type NotificationRow,
} from "./queries";
