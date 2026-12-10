import { Router } from "express";
import { z } from "zod";
import bcrypt from "bcryptjs";
import { UserModel } from "./user.model";
import { normalizePkPhone } from "../../shared/utils/phone";
import { generateAndSendOtp, verifyStoredOtp } from "./otp.provider";
import { issueTokenPair, rotateRefreshToken, revokeRefreshToken } from "./token.service";
import { requireAuth } from "../../shared/middleware/auth.middleware";
import { asyncHandler } from "../../shared/middleware/asyncHandler";
import { AppError } from "../../shared/errors/AppError";

export const authRouter = Router();

const registerSchema = z.object({
  fullName: z.string().trim().min(2).max(80),
  phoneNumber: z.string().min(10).max(20),
  password: z.string().min(8).max(72),
  role: z.enum(["customer", "worker"]).default("customer"),
});

const verifyOtpSchema = z.object({
  phoneNumber: z.string().min(10).max(20),
  otp: z.string().regex(/^\d{6}$/, "OTP must be 6 digits"),
});

const loginSchema = z.object({
  phoneNumber: z.string().min(10).max(20),
  password: z.string().min(1),
});

authRouter.post(
  "/register",
  asyncHandler(async (req, res) => {
    const input = registerSchema.parse(req.body);
    const phoneNumber = normalizePkPhone(input.phoneNumber);

    const existing = await UserModel.findOne({ phoneNumber });
    if (existing) {
      throw new AppError("Phone number is already registered", 409, "PHONE_EXISTS");
    }

    const passwordHash = await bcrypt.hash(input.password, 12);
    const user = await UserModel.create({
      fullName: input.fullName,
      phoneNumber,
      passwordHash,
      role: input.role,
      isPhoneVerified: false,
    });

    await generateAndSendOtp(phoneNumber);

    res.status(201).json({
      success: true,
      message: "Registered successfully. Verify the 6-digit OTP sent to your phone.",
      data: {
        user: {
          id: user._id.toString(),
          fullName: user.fullName,
          phoneNumber: user.phoneNumber,
          role: user.role,
          isPhoneVerified: user.isPhoneVerified,
          avatarUrl: user.avatarUrl || "",
        },
      },
    });
  })
);

authRouter.post(
  "/resend-otp",
  asyncHandler(async (req, res) => {
    const { phoneNumber: raw } = z.object({ phoneNumber: z.string() }).parse(req.body);
    const phoneNumber = normalizePkPhone(raw);

    const user = await UserModel.findOne({ phoneNumber });
    if (!user) {
      throw new AppError("Account not found", 404, "USER_NOT_FOUND");
    }
    if (user.isPhoneVerified) {
      throw new AppError("Phone number is already verified", 400, "ALREADY_VERIFIED");
    }

    await generateAndSendOtp(phoneNumber);
    res.json({ success: true, message: "OTP resent successfully" });
  })
);

authRouter.post(
  "/verify-otp",
  asyncHandler(async (req, res) => {
    const input = verifyOtpSchema.parse(req.body);
    const phoneNumber = normalizePkPhone(input.phoneNumber);

    await verifyStoredOtp(phoneNumber, input.otp);

    const user = await UserModel.findOneAndUpdate(
      { phoneNumber },
      { $set: { isPhoneVerified: true } },
      { new: true }
    );
    if (!user) {
      throw new AppError("Account not found", 404, "USER_NOT_FOUND");
    }

    const tokens = await issueTokenPair(user._id.toString(), user.role);

    res.json({
      success: true,
      data: {
        user: {
          id: user._id.toString(),
          fullName: user.fullName,
          phoneNumber: user.phoneNumber,
          role: user.role,
          isPhoneVerified: user.isPhoneVerified,
          avatarUrl: user.avatarUrl || "",
        },
        ...tokens,
      },
    });
  })
);

authRouter.post(
  "/login",
  asyncHandler(async (req, res) => {
    const input = loginSchema.parse(req.body);
    const phoneNumber = normalizePkPhone(input.phoneNumber);

    const user = await UserModel.findOne({ phoneNumber });
    if (!user || !(await bcrypt.compare(input.password, user.passwordHash))) {
      throw new AppError("Invalid phone number or password", 401, "INVALID_CREDENTIALS");
    }
    if (!user.isPhoneVerified) {
      throw new AppError("Please verify your phone number via OTP first", 403, "PHONE_NOT_VERIFIED");
    }

    const tokens = await issueTokenPair(user._id.toString(), user.role);

    res.json({
      success: true,
      data: {
        user: {
          id: user._id.toString(),
          fullName: user.fullName,
          phoneNumber: user.phoneNumber,
          role: user.role,
          isPhoneVerified: user.isPhoneVerified,
          avatarUrl: user.avatarUrl || "",
        },
        ...tokens,
      },
    });
  })
);

authRouter.post(
  "/refresh",
  asyncHandler(async (req, res) => {
    const { refreshToken } = z.object({ refreshToken: z.string().min(1) }).parse(req.body);
    const userId = await rotateRefreshToken(refreshToken);

    const user = await UserModel.findById(userId);
    if (!user) {
      throw new AppError("User no longer exists", 401, "USER_NOT_FOUND");
    }

    const tokens = await issueTokenPair(user._id.toString(), user.role);
    res.json({ success: true, data: tokens });
  })
);

authRouter.post(
  "/logout",
  asyncHandler(async (req, res) => {
    const refreshToken = req.body?.refreshToken;
    if (typeof refreshToken === "string") {
      await revokeRefreshToken(refreshToken);
    }
    res.json({ success: true, message: "Logged out" });
  })
);

authRouter.get(
  "/me",
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = await UserModel.findById(req.user!.id).select("-passwordHash");
    if (!user) {
      throw new AppError("User not found", 404, "USER_NOT_FOUND");
    }
    res.json({
      success: true,
      data: {
        user: {
          id: user._id.toString(),
          fullName: user.fullName,
          phoneNumber: user.phoneNumber,
          role: user.role,
          isPhoneVerified: user.isPhoneVerified,
          avatarUrl: user.avatarUrl || "",
        },
      },
    });
  })
);
