import mongoose, { Schema, Document } from "mongoose";

export type UserRole = "customer" | "worker";

export interface IUser extends Document {
  fullName: string;
  phoneNumber: string;
  passwordHash: string;
  role: UserRole;
  isPhoneVerified: boolean;
  avatarUrl?: string;
  createdAt: Date;
  updatedAt: Date;
}

const userSchema = new Schema<IUser>(
  {
    fullName: { type: String, required: true, trim: true, minlength: 2, maxlength: 80 },
    phoneNumber: { type: String, required: true, unique: true, index: true },
    passwordHash: { type: String, required: true },
    role: { type: String, enum: ["customer", "worker"], default: "customer" },
    isPhoneVerified: { type: Boolean, default: false },
    avatarUrl: { type: String, default: "" },
  },
  { timestamps: true }
);

export const UserModel = mongoose.model<IUser>("User", userSchema);
