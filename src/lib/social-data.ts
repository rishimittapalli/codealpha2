import { supabase } from "@/integrations/supabase/client";
import brunchAsset from "@/assets/mini-brunch.png.asset.json";
import ceramicsAsset from "@/assets/mini-ceramics.png.asset.json";
import coastAsset from "@/assets/mini-coast.png.asset.json";
import type { Tables } from "@/integrations/supabase/types";
import { isUploadableImage } from "@/lib/social-rules";

type ProfileRow = Tables<"profiles">;
type PostRow = Tables<"posts">;
type CommentRow = Tables<"comments">;
type FollowRow = Tables<"follows">;
type SafeProfileRow = Pick<ProfileRow, "id" | "username" | "full_name" | "bio" | "avatar_url" | "created_at" | "is_public">;
type OwnFollowRow = Pick<FollowRow, "follower_id" | "followed_id" | "created_at">;

export type SocialProfile = SafeProfileRow & {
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
  commentCount: number;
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
  follows: OwnFollowRow[];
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

async function loadOwnFollows(viewerId: string | null): Promise<OwnFollowRow[]> {
  if (!viewerId) return [];

  const { data, error } = await supabase
    .from("follows")
    .select("follower_id,followed_id,created_at")
    .eq("follower_id", viewerId)
    .limit(2000);

  if (error) throw error;
  return data ?? [];
}

async function loadOwnLikedPostIds(viewerId: string | null, postIds: string[]): Promise<Set<string>> {
  if (!viewerId || postIds.length === 0) return new Set();

  const { data, error } = await supabase
    .from("likes")
    .select("post_id")
    .eq("user_id", viewerId)
    .in("post_id", postIds);

  if (error) throw error;
  return new Set((data ?? []).map((like) => like.post_id));
}

async function loadPostEngagementCounts(postIds: string[]) {
  if (postIds.length === 0) return [];

  const { data, error } = await supabase.rpc("get_post_engagement_counts", { _post_ids: postIds });
  if (error) throw error;
  return data ?? [];
}

async function loadProfileFollowCounts(profileIds: string[]) {
  if (profileIds.length === 0) return [];

  const { data, error } = await supabase.rpc("get_profile_follow_counts", { _profile_ids: profileIds });
  if (error) throw error;
  return data ?? [];
}

export async function loadSocialSnapshot(viewerId: string | null): Promise<SocialSnapshot> {
  const [profilesResult, postsResult, follows] = await Promise.all([
    supabase
      .from("profiles")
      .select("id,username,full_name,bio,avatar_url,created_at,is_public")
      .order("created_at", { ascending: false })
      .limit(200),
    supabase
      .from("posts")
      .select("id,author_id,content,image_url,created_at,is_public")
      .order("created_at", { ascending: false })
      .limit(40),
    loadOwnFollows(viewerId),
  ]);

  if (profilesResult.error) throw profilesResult.error;
  if (postsResult.error) throw postsResult.error;

  const profileRows = profilesResult.data ?? [];
  const postRows = postsResult.data ?? [];
  const postIds = postRows.map((post) => post.id);
  const profileIds = profileRows.map((profile) => profile.id);

  const [commentsResult, postEngagementCounts, profileFollowCounts, likedPostIds] = await Promise.all([
    postIds.length > 0
      ? supabase
          .from("comments")
          .select("id,post_id,author_id,content,created_at")
          .in("post_id", postIds)
          .order("created_at", { ascending: true })
          .limit(500)
      : Promise.resolve({ data: [] as CommentRow[], error: null }),
    loadPostEngagementCounts(postIds),
    loadProfileFollowCounts(profileIds),
    loadOwnLikedPostIds(viewerId, postIds),
  ]);

  if (commentsResult.error) throw commentsResult.error;
  const commentRows = commentsResult.data ?? [];
  const profileCountsById = new Map(profileFollowCounts.map((counts) => [counts.profile_id, counts]));
  const postCountsById = new Map(postEngagementCounts.map((counts) => [counts.post_id, counts]));

  const profileRowsWithImages = await Promise.all(
    profileRows.map(async (profile) => ({
      profile,
      avatarSrc: await resolveImageSource(profile.avatar_url),
    })),
  );
  const profiles: SocialProfile[] = profileRowsWithImages.map(({ profile, avatarSrc }) => ({
    ...profile,
    avatarSrc,
    followerCount: profileCountsById.get(profile.id)?.follower_count ?? 0,
    followingCount: profileCountsById.get(profile.id)?.following_count ?? 0,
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
    const engagementCounts = postCountsById.get(post.id);
    return [{
      ...post,
      author,
      imageSrc,
      likeCount: engagementCounts?.like_count ?? 0,
      likedByMe: likedPostIds.has(post.id),
      commentCount: engagementCounts?.comment_count ?? 0,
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