import mongoose, { Schema, Document, Types } from "mongoose";

export interface IBookingMessage extends Document {
  bookingId: Types.ObjectId;
  senderId: Types.ObjectId;
  senderRole: "customer" | "worker";
  text: string;
  createdAt: Date;
}

const bookingMessageSchema = new Schema<IBookingMessage>(
  {
    bookingId: { type: Schema.Types.ObjectId, ref: "Booking", required: true, index: true },
    senderId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    senderRole: { type: String, enum: ["customer", "worker"], required: true },
    text: { type: String, required: true, trim: true, minlength: 1, maxlength: 600 },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

export const BookingMessageModel = mongoose.model<IBookingMessage>(
  "BookingMessage",
  bookingMessageSchema
);
