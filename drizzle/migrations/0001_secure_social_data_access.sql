ALTER TABLE public.posts ADD COLUMN IF NOT EXISTS is_public boolean NOT NULL DEFAULT true;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS is_public boolean NOT NULL DEFAULT true;

DROP POLICY IF EXISTS "Profiles are visible to everyone" ON public.profiles;
DROP POLICY IF EXISTS "Members can create their own profile" ON public.profiles;
DROP POLICY IF EXISTS "Members can update their own profile" ON public.profiles;
CREATE POLICY "Public profiles and their owners can be viewed"
  ON public.profiles FOR SELECT TO anon, authenticated
  USING (is_public IS TRUE OR id = (SELECT auth.uid()));
CREATE POLICY "Members can create their own profile"
  ON public.profiles FOR INSERT TO authenticated
  WITH CHECK (id = (SELECT auth.uid()) AND auth_user_id = (SELECT auth.uid()));
CREATE POLICY "Members can update their own profile"
  ON public.profiles FOR UPDATE TO authenticated
  USING (id = (SELECT auth.uid()) AND auth_user_id = (SELECT auth.uid()))
  WITH CHECK (id = (SELECT auth.uid()) AND auth_user_id = (SELECT auth.uid()));

REVOKE SELECT ON TABLE public.profiles FROM anon, authenticated;
GRANT SELECT (id, username, full_name, bio, avatar_url, created_at, is_public)
  ON TABLE public.profiles TO anon, authenticated;

DROP POLICY IF EXISTS "Posts are visible to everyone" ON public.posts;
DROP POLICY IF EXISTS "Members can create their own posts" ON public.posts;
DROP POLICY IF EXISTS "Members can update their own posts" ON public.posts;
DROP POLICY IF EXISTS "Members can delete their own posts" ON public.posts;
CREATE POLICY "Public posts and their owners can be viewed"
  ON public.posts FOR SELECT TO anon, authenticated
  USING (is_public IS TRUE OR author_id = (SELECT auth.uid()));
CREATE POLICY "Members can create their own posts"
  ON public.posts FOR INSERT TO authenticated
  WITH CHECK (author_id = (SELECT auth.uid()));
CREATE POLICY "Members can update their own posts"
  ON public.posts FOR UPDATE TO authenticated
  USING (author_id = (SELECT auth.uid()))
  WITH CHECK (author_id = (SELECT auth.uid()));
CREATE POLICY "Members can delete their own posts"
  ON public.posts FOR DELETE TO authenticated
  USING (author_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "Comments are visible to everyone" ON public.comments;
DROP POLICY IF EXISTS "Members can comment as themselves" ON public.comments;
DROP POLICY IF EXISTS "Members can delete their own comments" ON public.comments;
CREATE POLICY "Public post comments and their authors can be viewed"
  ON public.comments FOR SELECT TO anon, authenticated
  USING (
    author_id = (SELECT auth.uid())
    OR EXISTS (
      SELECT 1 FROM public.posts AS visible_post
      WHERE visible_post.id = comments.post_id
        AND (visible_post.is_public IS TRUE OR visible_post.author_id = (SELECT auth.uid()))
    )
  );
CREATE POLICY "Members can comment as themselves"
  ON public.comments FOR INSERT TO authenticated
  WITH CHECK (
    author_id = (SELECT auth.uid())
    AND EXISTS (
      SELECT 1 FROM public.posts AS visible_post
      WHERE visible_post.id = comments.post_id
        AND visible_post.is_public IS TRUE
    )
  );
CREATE POLICY "Members can delete their own comments"
  ON public.comments FOR DELETE TO authenticated
  USING (author_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "Like counts are visible to everyone" ON public.likes;
DROP POLICY IF EXISTS "Members can like as themselves" ON public.likes;
DROP POLICY IF EXISTS "Members can remove their own likes" ON public.likes;
CREATE POLICY "Members can view their own likes"
  ON public.likes FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()));
CREATE POLICY "Members can like public posts as themselves"
  ON public.likes FOR INSERT TO authenticated
  WITH CHECK (
    user_id = (SELECT auth.uid())
    AND EXISTS (
      SELECT 1 FROM public.posts AS visible_post
      WHERE visible_post.id = likes.post_id
        AND visible_post.is_public IS TRUE
    )
  );
CREATE POLICY "Members can remove their own likes"
  ON public.likes FOR DELETE TO authenticated
  USING (user_id = (SELECT auth.uid()));
REVOKE SELECT ON TABLE public.likes FROM anon, authenticated;
GRANT SELECT ON TABLE public.likes TO authenticated;

DROP POLICY IF EXISTS "Follow counts are visible to everyone" ON public.follows;
DROP POLICY IF EXISTS "Members can follow from their own account" ON public.follows;
DROP POLICY IF EXISTS "Members can unfollow from their own account" ON public.follows;
CREATE POLICY "Members can view their own follows"
  ON public.follows FOR SELECT TO authenticated
  USING (follower_id = (SELECT auth.uid()));
CREATE POLICY "Members can follow public profiles from their own account"
  ON public.follows FOR INSERT TO authenticated
  WITH CHECK (
    follower_id = (SELECT auth.uid())
    AND followed_id <> (SELECT auth.uid())
    AND EXISTS (
      SELECT 1 FROM public.profiles AS visible_profile
      WHERE visible_profile.id = follows.followed_id
        AND visible_profile.is_public IS TRUE
    )
  );
CREATE POLICY "Members can unfollow from their own account"
  ON public.follows FOR DELETE TO authenticated
  USING (follower_id = (SELECT auth.uid()));
REVOKE SELECT ON TABLE public.follows FROM anon, authenticated;
GRANT SELECT ON TABLE public.follows TO authenticated;

CREATE OR REPLACE FUNCTION public.get_post_engagement_counts(_post_ids uuid[])
RETURNS TABLE (post_id uuid, like_count bigint, comment_count bigint)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    visible_post.id,
    (SELECT count(*) FROM public.likes AS post_like WHERE post_like.post_id = visible_post.id),
    (SELECT count(*) FROM public.comments AS post_comment WHERE post_comment.post_id = visible_post.id)
  FROM public.posts AS visible_post
  WHERE visible_post.id = ANY(COALESCE(_post_ids, ARRAY[]::uuid[]))
    AND (visible_post.is_public IS TRUE OR visible_post.author_id = (SELECT auth.uid()))
$$;
REVOKE ALL ON FUNCTION public.get_post_engagement_counts(uuid[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_post_engagement_counts(uuid[]) TO anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.get_profile_follow_counts(_profile_ids uuid[])
RETURNS TABLE (profile_id uuid, follower_count bigint, following_count bigint)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    visible_profile.id,
    (SELECT count(*) FROM public.follows AS incoming_follow WHERE incoming_follow.followed_id = visible_profile.id),
    (SELECT count(*) FROM public.follows AS outgoing_follow WHERE outgoing_follow.follower_id = visible_profile.id)
  FROM public.profiles AS visible_profile
  WHERE visible_profile.id = ANY(COALESCE(_profile_ids, ARRAY[]::uuid[]))
    AND (visible_profile.is_public IS TRUE OR visible_profile.id = (SELECT auth.uid()))
$$;
REVOKE ALL ON FUNCTION public.get_profile_follow_counts(uuid[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_profile_follow_counts(uuid[]) TO anon, authenticated, service_role;

DROP POLICY IF EXISTS "Social photos can be viewed through signed links" ON storage.objects;
CREATE POLICY "Public social photos and their owners can be viewed"
  ON storage.objects FOR SELECT TO anon, authenticated
  USING (
    bucket_id = 'mini-social-media'
    AND (
      (storage.foldername(name))[1] = (SELECT auth.uid())::text
      OR EXISTS (
        SELECT 1 FROM public.posts AS public_post
        WHERE public_post.image_url = storage.objects.name
          AND public_post.author_id::text = (storage.foldername(storage.objects.name))[1]
          AND public_post.is_public IS TRUE
      )
      OR EXISTS (
        SELECT 1 FROM public.profiles AS public_profile
        WHERE public_profile.avatar_url = storage.objects.name
          AND public_profile.id::text = (storage.foldername(storage.objects.name))[1]
          AND public_profile.is_public IS TRUE
      )
    )
  );