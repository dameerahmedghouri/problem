import { Router } from "express";
import mongoose, { type Types } from "mongoose";
import { NotificationModel } from "./notification.model";
import { requireAuth } from "../../shared/middleware/auth.middleware";
import { asyncHandler } from "../../shared/middleware/asyncHandler";
import { getIO } from "../../realtime/socket";

export async function dispatchNotification(params: {
  userId: Types.ObjectId | string;
  bookingId?: Types.ObjectId | string;
  type: string;
  title: string;
  body: string;
}): Promise<void> {
  const doc = await NotificationModel.create({
    userId: params.userId,
    bookingId: params.bookingId,
    type: params.type,
    title: params.title,
    body: params.body,
  });

  const io = getIO();
  if (io) {
    io.to(`user:${params.userId.toString()}`).emit("notification:new", {
      id: doc._id.toString(),
      bookingId: params.bookingId ? params.bookingId.toString() : undefined,
      type: doc.type,
      title: doc.title,
      body: doc.body,
      createdAt: doc.createdAt.toISOString(),
    });
  }
}

export const notificationRouter = Router();

notificationRouter.get(
  "/",
  requireAuth,
  asyncHandler(async (req, res) => {
    const uid = req.user!.id;
    const [items, unreadCount] = await Promise.all([
      NotificationModel.find({ userId: uid }).sort({ createdAt: -1 }).limit(40).lean(),
      NotificationModel.countDocuments({ userId: uid, readAt: null }),
    ]);
    res.json({ success: true, data: { notifications: items, unreadCount } });
  })
);

notificationRouter.post(
  "/read-all",
  requireAuth,
  asyncHandler(async (req, res) => {
    await NotificationModel.updateMany(
      { userId: req.user!.id, readAt: null },
      { $set: { readAt: new Date() } }
    );
    res.json({ success: true });
  })
);

notificationRouter.post(
  "/:id/read",
  requireAuth,
  asyncHandler(async (req, res) => {
    if (mongoose.isValidObjectId(req.params.id)) {
      await NotificationModel.updateOne(
        { _id: req.params.id, userId: req.user!.id, readAt: null },
        { $set: { readAt: new Date() } }
      );
    }
    res.json({ success: true });
  })
);
