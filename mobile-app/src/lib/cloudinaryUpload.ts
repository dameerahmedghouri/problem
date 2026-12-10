import axios from "axios";
import * as ImagePicker from "expo-image-picker";
import { api } from "../api/client";

export interface PortfolioMediaItem {
  url: string;
  type: "image" | "video";
  caption?: string;
}

export interface PickedUploadAsset {
  uri: string;
  fileName?: string | null;
  mimeType?: string | null;
  fileSize?: number | null;
  mediaType: "image" | "video";
}

const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB
const MAX_VIDEO_BYTES = 25 * 1024 * 1024; // 25 MB

const ALLOWED_IMAGE_MIMES = ["image/jpeg", "image/jpg", "image/png", "image/webp"];
const ALLOWED_VIDEO_MIMES = ["video/mp4", "video/quicktime", "video/x-m4v", "video/3gpp"];

const DANGEROUS_EXT_REGEX =
  /\.(exe|sh|bat|cmd|ps1|js|mjs|cjs|ts|jsx|tsx|php|py|rb|pl|apk|aab|xapk|zip|rar|7z|tar|gz|html|htm|svg|xml|bin|dll|so|msi)(\?|$)/i;

function detectMediaType(asset: ImagePicker.ImagePickerAsset): "image" | "video" {
  if (asset.type === "video") return "video";
  const mime = (asset.mimeType ?? "").toLowerCase();
  const nameAndUri = `${asset.fileName ?? ""} ${asset.uri}`.toLowerCase();
  if (mime.startsWith("video/") || /\.(mp4|mov|m4v|3gp)(\?|$)/.test(nameAndUri)) {
    return "video";
  }
  return "image";
}

export function validateAssetSecurity(
  asset: PickedUploadAsset,
  resourceType: "image" | "video"
): void {
  const mime = (asset.mimeType ?? "").toLowerCase();
  const uriOrName = `${asset.fileName ?? ""} ${asset.uri}`.toLowerCase();

  if (DANGEROUS_EXT_REGEX.test(uriOrName)) {
    throw new Error("Security block: yeh file type allow nahi hai.");
  }

  if (resourceType === "image") {
    const validMime = !mime || ALLOWED_IMAGE_MIMES.includes(mime);
    const validExt = /\.(jpe?g|png|webp)(\?|$)/i.test(uriOrName);
    if (!validMime && !validExt) {
      throw new Error("Sirf JPG, JPEG, PNG ya WEBP image allow hai.");
    }
    if (typeof asset.fileSize === "number" && asset.fileSize > MAX_IMAGE_BYTES) {
      throw new Error("Image size 5 MB se kam hona chahiye.");
    }
  } else {
    const validMime = !mime || ALLOWED_VIDEO_MIMES.includes(mime);
    const validExt = /\.(mp4|mov|m4v|3gp)(\?|$)/i.test(uriOrName);
    if (!validMime && !validExt) {
      throw new Error("Sirf MP4 ya MOV video allow hai.");
    }
    if (typeof asset.fileSize === "number" && asset.fileSize > MAX_VIDEO_BYTES) {
      throw new Error("Video size 25 MB se kam hona chahiye.");
    }
  }
}

export async function pickAnyMediaAsset(
  allowVideo = true
): Promise<PickedUploadAsset | null> {
  const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!perm.granted) {
    throw new Error("Media/files select karne ke liye permission allow karein.");
  }

  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: allowVideo ? ["images", "videos"] : ["images"],
    allowsEditing: false,
    quality: 0.75,
    videoMaxDuration: 30,
    legacy: true,
  });

  if (result.canceled || !result.assets?.[0]) {
    return null;
  }

  const asset = result.assets[0];
  const mediaType = allowVideo ? detectMediaType(asset) : "image";
  const picked: PickedUploadAsset = {
    uri: asset.uri,
    fileName: asset.fileName ?? null,
    mimeType: asset.mimeType ?? null,
    fileSize: asset.fileSize ?? null,
    mediaType,
  };

  validateAssetSecurity(picked, mediaType);
  return picked;
}

export async function pickMediaAsset(
  mediaTypes: "images" | "videos" = "images"
): Promise<PickedUploadAsset | null> {
  return pickAnyMediaAsset(mediaTypes === "videos");
}

export async function uploadAssetToCloudinary(
  asset: PickedUploadAsset,
  purpose: "avatar" | "verification" | "portfolio",
  resourceType?: "image" | "video"
): Promise<string> {
  const resolvedType = resourceType ?? asset.mediaType;
  validateAssetSecurity(asset, resolvedType);

  const signRes = await api.post("/media/sign", {
    purpose,
    resourceType: resolvedType,
  });
  const { cloudName, apiKey, timestamp, folder, signature } = signRes.data?.data ?? {};

  if (!cloudName || !apiKey || !timestamp || !signature) {
    throw new Error("Cloudinary signature nahi mila. Backend .env check karein.");
  }

  const uri = asset.uri;
  const fallbackName = resolvedType === "video" ? "work_clip.mp4" : "profile_pic.jpg";
  const rawName = (asset.fileName || uri.split("/").pop() || fallbackName).split("?")[0];
  const safeName = rawName.replace(/[^a-zA-Z0-9._-]/g, "_");
  const mimeType =
    asset.mimeType || (resolvedType === "video" ? "video/mp4" : "image/jpeg");

  const formData = new FormData();
  formData.append("file", {
    uri,
    name: safeName,
    type: mimeType,
  } as unknown as Blob);
  formData.append("api_key", String(apiKey));
  formData.append("timestamp", String(timestamp));
  formData.append("folder", String(folder));
  formData.append("signature", String(signature));

  const uploadUrl = `https://api.cloudinary.com/v1_1/${cloudName}/${resolvedType}/upload`;
  const res = await axios.post(uploadUrl, formData, {
    headers: { "Content-Type": "multipart/form-data" },
    timeout: 90000,
  });

  const secureUrl = res.data?.secure_url;
  if (!secureUrl) {
    throw new Error("Cloudinary se secure_url wapas nahi aaya.");
  }

  return String(secureUrl);
}

export async function saveUserAvatarUrl(avatarUrl: string): Promise<void> {
  await api.patch("/media/avatar", { avatarUrl });
}

export async function saveWorkerVerificationDoc(verificationDocUrl: string): Promise<void> {
  await api.patch("/media/worker-media", { verificationDocUrl });
}

export async function addWorkerPortfolioMedia(item: PortfolioMediaItem): Promise<void> {
  await api.patch("/media/worker-media", { addPortfolioItem: item });
}

export async function removeWorkerPortfolioMedia(removePortfolioUrl: string): Promise<void> {
  await api.patch("/media/worker-media", { removePortfolioUrl });
}
