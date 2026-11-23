import { supabase } from "@/integrations/supabase/client";
import brunchAsset from "@/assets/mini-brunch.png.asset.json";
import ceramicsAsset from "@/assets/mini-ceramics.png.asset.json";
import coastAsset from "@/assets/mini-coast.png.asset.json";
import type { Tables } from "@/integrations/supabase/types";
import { isUploadableImage } from "@/lib/social-rules";

type ProfileRow = Tables<"profiles">;
type PostRow = Tables<"posts">;
type CommentRow = Tables<"comments">;
type LikeRow = Tables<"likes">;
type FollowRow = Tables<"follows">;

export type SocialProfile = ProfileRow & {
  avatarSrc: string | null;
  followerCount: number;
  followingCount: number;
  isFollowing: boolean;
};

export type SocialComment = CommentRow & {
  author: SocialProfile;
};

export type SocialPost = PostRow & {
  author: SocialProfile;
  imageSrc: string | null;
  likeCount: number;
  likedByMe: boolean;
  comments: SocialComment[];
};

export type SocialActivity = {
  id: string;
  kind: "post" | "comment" | "follow";
  actor: SocialProfile;
  targetName: string | null;
  detail: string;
  createdAt: string;
};

export type SocialSnapshot = {
  profiles: SocialProfile[];
  posts: SocialPost[];
  follows: FollowRow[];
  activity: SocialActivity[];
};

const demoImages: Record<string, string> = {
  "demo:brunch": brunchAsset.url,
  "demo:ceramics": ceramicsAsset.url,
  "demo:coast": coastAsset.url,
};

async function resolveImageSource(value: string | null): Promise<string | null> {
  if (!value) return null;
  const demoImage = demoImages[value];
  if (demoImage) return demoImage;
  if (value.startsWith("/__l5e/assets-v1/")) return value;

  const segments = value.split("/");
  if (segments.length !== 2 || segments.some((segment) => !segment || segment === "..")) {
    return null;
  }

  const { data, error } = await supabase.storage
    .from("mini-social-media")
    .createSignedUrl(value, 60 * 60);

  return error ? null : data.signedUrl;
}

export async function loadSocialSnapshot(viewerId: string | null): Promise<SocialSnapshot> {
  const [profilesResult, postsResult, followsResult] = await Promise.all([
    supabase.from("profiles").select("*").order("created_at", { ascending: false }).limit(200),
    supabase.from("posts").select("*").order("created_at", { ascending: false }).limit(40),
    supabase.from("follows").select("*").limit(2000),
  ]);

  if (profilesResult.error) throw profilesResult.error;
  if (postsResult.error) throw postsResult.error;
  if (followsResult.error) throw followsResult.error;

  const profileRows = profilesResult.data ?? [];
  const postRows = postsResult.data ?? [];
  const follows = followsResult.data ?? [];
  const postIds = postRows.map((post) => post.id);

  let commentRows: CommentRow[] = [];
  let likeRows: LikeRow[] = [];
  if (postIds.length > 0) {
    const [commentsResult, likesResult] = await Promise.all([
      supabase
        .from("comments")
        .select("*")
        .in("post_id", postIds)
        .order("created_at", { ascending: true })
        .limit(500),
      supabase.from("likes").select("*").in("post_id", postIds).limit(2000),
    ]);

    if (commentsResult.error) throw commentsResult.error;
    if (likesResult.error) throw likesResult.error;
    commentRows = commentsResult.data ?? [];
    likeRows = likesResult.data ?? [];
  }

  const followerCounts = new Map<string, number>();
  const followingCounts = new Map<string, number>();
  for (const follow of follows) {
    followerCounts.set(follow.followed_id, (followerCounts.get(follow.followed_id) ?? 0) + 1);
    followingCounts.set(follow.follower_id, (followingCounts.get(follow.follower_id) ?? 0) + 1);
  }

  const profileRowsWithImages = await Promise.all(
    profileRows.map(async (profile) => ({
      profile,
      avatarSrc: await resolveImageSource(profile.avatar_url),
    })),
  );
  const profiles: SocialProfile[] = profileRowsWithImages.map(({ profile, avatarSrc }) => ({
    ...profile,
    avatarSrc,
    followerCount: followerCounts.get(profile.id) ?? 0,
    followingCount: followingCounts.get(profile.id) ?? 0,
    isFollowing: follows.some(
      (follow) => follow.follower_id === viewerId && follow.followed_id === profile.id,
    ),
  }));
  const profilesById = new Map(profiles.map((profile) => [profile.id, profile]));

  const commentsByPost = new Map<string, SocialComment[]>();
  for (const comment of commentRows) {
    const author = profilesById.get(comment.author_id);
    if (!author) continue;
    const grouped = commentsByPost.get(comment.post_id) ?? [];
    grouped.push({ ...comment, author });
    commentsByPost.set(comment.post_id, grouped);
  }

  const postsWithImages = await Promise.all(
    postRows.map(async (post) => ({ post, imageSrc: await resolveImageSource(post.image_url) })),
  );
  const posts = postsWithImages.flatMap(({ post, imageSrc }) => {
    const author = profilesById.get(post.author_id);
    if (!author) return [];
    const postLikes = likeRows.filter((like) => like.post_id === post.id);
    return [{
      ...post,
      author,
      imageSrc,
      likeCount: postLikes.length,
      likedByMe: viewerId ? postLikes.some((like) => like.user_id === viewerId) : false,
      comments: commentsByPost.get(post.id) ?? [],
    }];
  });

  const activity: SocialActivity[] = [
    ...posts.map((post) => ({
      id: `post-${post.id}`,
      kind: "post" as const,
      actor: post.author,
      targetName: null,
      detail: "shared a new post",
      createdAt: post.created_at,
    })),
    ...commentRows.flatMap((comment) => {
      const actor = profilesById.get(comment.author_id);
      const target = posts.find((post) => post.id === comment.post_id);
      return actor && target
        ? [{
            id: `comment-${comment.id}`,
            kind: "comment" as const,
            actor,
            targetName: `@${target.author.username}`,
            detail: "left a comment",
            createdAt: comment.created_at,
          }]
        : [];
    }),
    ...follows.flatMap((follow) => {
      const actor = profilesById.get(follow.follower_id);
      const target = profilesById.get(follow.followed_id);
      return actor && target
        ? [{
            id: `follow-${follow.follower_id}-${follow.followed_id}`,
            kind: "follow" as const,
            actor,
            targetName: `@${target.username}`,
            detail: "started following",
            createdAt: follow.created_at,
          }]
        : [];
    }),
  ].sort((left, right) => right.createdAt.localeCompare(left.createdAt));

  return { profiles, posts, follows, activity };
}

export async function uploadSocialImage(file: File, userId: string): Promise<string> {
  if (!isUploadableImage(file)) {
    throw new Error("Choose a JPG, PNG, WebP, or GIF image up to 8 MB.");
  }

  const extensions: Record<string, string> = {
    "image/jpeg": "jpg",
    "image/png": "png",
    "image/webp": "webp",
    "image/gif": "gif",
  };
  const extension = extensions[file.type];
  if (!extension) throw new Error("This image type is not supported.");

  const path = `${userId}/${crypto.randomUUID()}.${extension}`;
  const { data, error } = await supabase.storage
    .from("mini-social-media")
    .upload(path, file, { cacheControl: "3600", contentType: file.type, upsert: false });
  if (error) throw error;
  return data.path;
}

export async function removeSocialImage(path: string | null): Promise<void> {
  if (!path || path.startsWith("demo:") || path.startsWith("/__l5e/assets-v1/")) return;
  const { error } = await supabase.storage.from("mini-social-media").remove([path]);
  if (error) throw error;
}