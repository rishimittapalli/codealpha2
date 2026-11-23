import { z } from "zod";

export const MAX_POST_LENGTH = 2000;
export const MAX_COMMENT_LENGTH = 500;
export const MAX_BIO_LENGTH = 160;
export const MAX_IMAGE_BYTES = 8 * 1024 * 1024;

const usernameSchema = z
  .string()
  .trim()
  .min(3, "Use at least 3 characters.")
  .max(24, "Use no more than 24 characters.")
  .regex(/^[a-z0-9_]+$/, "Use lowercase letters, numbers, or underscores.");

export const registrationSchema = z.object({
  fullName: z.string().trim().min(1, "Add your name.").max(60, "Keep your name under 60 characters."),
  username: usernameSchema,
  email: z.string().trim().email("Enter a valid email address.").max(255, "Email is too long."),
  password: z.string().min(8, "Use at least 8 characters.").max(72, "Password is too long."),
});

export const loginSchema = z.object({
  email: z.string().trim().email("Enter a valid email address.").max(255, "Email is too long."),
  password: z.string().min(1, "Enter your password."),
});

export const profileSchema = z.object({
  fullName: z.string().trim().min(1, "Add your name.").max(60, "Keep your name under 60 characters."),
  username: usernameSchema,
  bio: z.string().trim().max(MAX_BIO_LENGTH, "Keep your bio under 160 characters."),
});

export const postSchema = z.object({
  content: z.string().trim().max(MAX_POST_LENGTH, "Posts can be up to 2,000 characters."),
  imageUrl: z.string().nullable(),
}).refine(({ content, imageUrl }) => content.length > 0 || imageUrl !== null, {
  message: "Add a thought or a photo before sharing.",
  path: ["content"],
});

export const commentSchema = z
  .string()
  .trim()
  .min(1, "Write a comment first.")
  .max(MAX_COMMENT_LENGTH, "Comments can be up to 500 characters.");

export const acceptedImageTypes = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"]);

export function isUploadableImage(file: { size: number; type: string }): boolean {
  return file.size > 0 && file.size <= MAX_IMAGE_BYTES && acceptedImageTypes.has(file.type);
}

export function getLikeAction(isLiked: boolean): "insert" | "delete" {
  return isLiked ? "delete" : "insert";
}