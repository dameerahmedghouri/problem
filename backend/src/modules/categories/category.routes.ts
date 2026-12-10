import { Router } from "express";

export const SERVICE_CATEGORIES = [
  { slug: "plumber", label: "Plumber", labelUr: "پلمبر", icon: "wrench" },
  { slug: "electrician", label: "Electrician", labelUr: "الیکٹریشن", icon: "zap" },
  { slug: "ac_technician", label: "AC Technician", labelUr: "اے سی ٹیکنیشن", icon: "wind" },
  { slug: "carpenter", label: "Carpenter", labelUr: "بڑھئی", icon: "hammer" },
  { slug: "painter", label: "Painter", labelUr: "پینٹر", icon: "paintbrush" },
  { slug: "appliance_repair", label: "Appliance Repair", labelUr: "اپلائنس ریپیئر", icon: "settings" },
] as const;

export const categoryRouter = Router();

categoryRouter.get("/", (_req, res) => {
  res.json({ success: true, data: { categories: SERVICE_CATEGORIES } });
});
