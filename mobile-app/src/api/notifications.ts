import { api } from "./client";

export interface NotificationItem {
  _id: string;
  bookingId?: string;
  type: string;
  title: string;
  body: string;
  readAt?: string | null;
  createdAt: string;
}

export async function fetchNotifications(): Promise<{
  notifications: NotificationItem[];
  unreadCount: number;
}> {
  const res = await api.get("/notifications");
  return {
    notifications: res.data?.data?.notifications ?? [],
    unreadCount: res.data?.data?.unreadCount ?? 0,
  };
}

export async function markAllNotificationsRead(): Promise<void> {
  await api.post("/notifications/read-all");
}
