import { Router, Request, Response } from "express";
import { z } from "zod";
import { requireAuth, requireRole } from "../shared/middleware/auth.middleware";
import { asyncHandler } from "../shared/middleware/asyncHandler";
import { AppError } from "../shared/errors/AppError";
import { UserModel } from "../modules/auth/user.model";
import { WorkerProfileModel } from "../modules/workers/worker.model";

const router = Router();

const httpsUrlSchema = z
  .string()
  .url()
  .refine((val) => val.startsWith("https://"), "Only HTTPS media URLs are allowed");

router.patch(
  "/avatar",
  requireAuth,
  asyncHandler(async (req: Request, res: Response) => {
    const parsed = z.object({ avatarUrl: httpsUrlSchema }).safeParse(req.body);
    if (!parsed.success) {
      throw new AppError("Valid HTTPS image URL required", 400, "INVALID_MEDIA_URL");
    }

    const user = await UserModel.findByIdAndUpdate(
      req.user!.id,
      { avatarUrl: parsed.data.avatarUrl },
      { new: true }
    ).select("-passwordHash");

    if (!user) {
      throw new AppError("User not found", 404, "USER_NOT_FOUND");
    }

    return res.json({ success: true, data: { user } });
  })
);

router.patch(
  "/worker-media",
  requireAuth,
  requireRole("worker"),
  asyncHandler(async (req: Request, res: Response) => {
    const schema = z.object({
      verificationDocUrl: httpsUrlSchema.optional(),
      addPortfolioItem: z
        .object({
          url: httpsUrlSchema,
          type: z.enum(["image", "video"]),
          caption: z.string().trim().max(120).optional(),
        })
        .optional(),
      removePortfolioUrl: httpsUrlSchema.optional(),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError("Invalid media payload", 400, "INVALID_MEDIA_PAYLOAD");
    }

    const profile = await WorkerProfileModel.findOne({ userId: req.user!.id });
    if (!profile) {
      throw new AppError("Pehle worker profile setup save karein", 404, "PROFILE_NOT_FOUND");
    }

    if (parsed.data.verificationDocUrl) {
      profile.verificationDocUrl = parsed.data.verificationDocUrl;
      // TODO(admin-panel): set verificationStatus="pending" and isIdVerified=false once admin review is built
      profile.verificationStatus = "verified";
      profile.isIdVerified = true;
    }

    if (parsed.data.addPortfolioItem) {
      const list = profile.portfolioMedia ?? [];
      list.unshift({
        url: parsed.data.addPortfolioItem.url,
        type: parsed.data.addPortfolioItem.type,
        caption: parsed.data.addPortfolioItem.caption ?? "",
      });
      profile.portfolioMedia = list.slice(0, 12);
    }

    if (parsed.data.removePortfolioUrl) {
      const list = profile.portfolioMedia ?? [];
      profile.portfolioMedia = list.filter(
        (item) => item.url !== parsed.data.removePortfolioUrl
      );
    }

    await profile.save();
    return res.json({ success: true, data: { profile } });
  })
);

export default router;
