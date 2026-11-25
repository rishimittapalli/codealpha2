import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

import {
  commentSchema,
  getLikeAction,
  isUploadableImage,
  MAX_COMMENT_LENGTH,
  MAX_IMAGE_BYTES,
  MAX_POST_LENGTH,
  postSchema,
  profileSchema,
  registrationSchema,
} from "@/lib/social-rules";

const migrationSql = readFileSync(
  resolve(process.cwd(), "drizzle/migrations/0000_create_mini_social_schema.sql"),
  "utf8",
);

describe("SocialSphere input and interaction rules", () => {
  it("accepts the requested name, email, username, and password registration fields", () => {
    expect(registrationSchema.safeParse({
      fullName: "Rishi Mittapalli",
      username: "rishi_m",
      email: "rishi@example.com",
      password: "social-pass-123",
    }).success).toBe(true);
  });

  it("limits post and comment text to their stated maximum lengths", () => {
    expect(postSchema.safeParse({ content: "x".repeat(MAX_POST_LENGTH), imageUrl: null }).success).toBe(true);
    expect(postSchema.safeParse({ content: "x".repeat(MAX_POST_LENGTH + 1), imageUrl: null }).success).toBe(false);
    expect(commentSchema.safeParse("x".repeat(MAX_COMMENT_LENGTH)).success).toBe(true);
    expect(commentSchema.safeParse("x".repeat(MAX_COMMENT_LENGTH + 1)).success).toBe(false);
  });

  it("keeps editable profile text within the defined limits", () => {
    expect(profileSchema.safeParse({
      fullName: "Ari Williams",
      username: "ari_daybook",
      bio: "x".repeat(160),
    }).success).toBe(true);
    expect(profileSchema.safeParse({
      fullName: "Ari Williams",
      username: "ari_daybook",
      bio: "x".repeat(161),
    }).success).toBe(false);
  });

  it("allows only supported image formats within the 8 MB upload limit", () => {
    expect(isUploadableImage({ size: MAX_IMAGE_BYTES, type: "image/jpeg" })).toBe(true);
    expect(isUploadableImage({ size: MAX_IMAGE_BYTES + 1, type: "image/jpeg" })).toBe(false);
    expect(isUploadableImage({ size: 1024, type: "image/svg+xml" })).toBe(false);
  });

  it("uses a unique user-and-post key so one member cannot add duplicate likes", () => {
    expect(migrationSql).toContain("PRIMARY KEY (user_id, post_id)");
    expect(getLikeAction(false)).toBe("insert");
    expect(getLikeAction(true)).toBe("delete");
  });

  it("prevents following the same member", () => {
    expect(migrationSql).toContain("CONSTRAINT follows_no_self_follow CHECK (follower_id <> followed_id)");
  });
});