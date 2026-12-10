import { Router, Request, Response } from "express";
import { v2 as cloudinary } from "cloudinary";
import { z } from "zod";
import { requireAuth } from "../shared/middleware/auth.middleware";

const router = Router();

const signSchema = z.object({
  purpose: z.enum(["avatar", "verification", "portfolio"]),
  resourceType: z.enum(["image", "video"]).default("image"),
});

router.post("/sign", requireAuth, (req: Request, res: Response) => {
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME?.trim();
  const apiKey = process.env.CLOUDINARY_API_KEY?.trim();
  const apiSecret = process.env.CLOUDINARY_API_SECRET?.trim();

  if (!cloudName || !apiKey || !apiSecret) {
    return res.status(503).json({
      success: false,
      message: "Cloudinary credentials backend .env mein set nahi hain.",
    });
  }

  const parsed = signSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      message: "Invalid upload parameters",
      details: parsed.error.flatten(),
    });
  }

  cloudinary.config({
    cloud_name: cloudName,
    api_key: apiKey,
    api_secret: apiSecret,
    secure: true,
  });

  const userId = (req as any).user?.id || "anon";
  const timestamp = Math.round(Date.now() / 1000);
  const folder = `problem_app/${parsed.data.purpose}/${userId}`;

  const signature = cloudinary.utils.api_sign_request(
    { timestamp, folder },
    apiSecret
  );

  return res.json({
    success: true,
    data: {
      cloudName,
      apiKey,
      timestamp,
      folder,
      signature,
      resourceType: parsed.data.resourceType,
    },
  });
});

export default router;
