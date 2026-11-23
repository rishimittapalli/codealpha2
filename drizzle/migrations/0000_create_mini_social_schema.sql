CREATE TABLE public.profiles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  auth_user_id uuid UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  username text NOT NULL UNIQUE CHECK (username ~ '^[a-z0-9_]{3,24}$'),
  full_name text NOT NULL CHECK (char_length(full_name) BETWEEN 1 AND 60),
  bio text NOT NULL DEFAULT '' CHECK (char_length(bio) <= 160),
  avatar_url text,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.profiles TO anon;
GRANT SELECT, INSERT, UPDATE ON public.profiles TO authenticated;
GRANT ALL ON public.profiles TO service_role;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Profiles are visible to everyone" ON public.profiles FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "Members can create their own profile" ON public.profiles FOR INSERT TO authenticated WITH CHECK (id = auth.uid() AND auth_user_id = auth.uid());
CREATE POLICY "Members can update their own profile" ON public.profiles FOR UPDATE TO authenticated USING (id = auth.uid() AND auth_user_id = auth.uid()) WITH CHECK (id = auth.uid() AND auth_user_id = auth.uid());

CREATE TABLE public.posts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  author_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  content text NOT NULL DEFAULT '' CHECK (char_length(content) <= 2000),
  image_url text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT posts_require_content_or_image CHECK (char_length(trim(content)) > 0 OR image_url IS NOT NULL)
);
GRANT SELECT ON public.posts TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.posts TO authenticated;
GRANT ALL ON public.posts TO service_role;
ALTER TABLE public.posts ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Posts are visible to everyone" ON public.posts FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "Members can create their own posts" ON public.posts FOR INSERT TO authenticated WITH CHECK (author_id = auth.uid());
CREATE POLICY "Members can update their own posts" ON public.posts FOR UPDATE TO authenticated USING (author_id = auth.uid()) WITH CHECK (author_id = auth.uid());
CREATE POLICY "Members can delete their own posts" ON public.posts FOR DELETE TO authenticated USING (author_id = auth.uid());

CREATE TABLE public.comments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id uuid NOT NULL REFERENCES public.posts(id) ON DELETE CASCADE,
  author_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  content text NOT NULL CHECK (char_length(trim(content)) BETWEEN 1 AND 500),
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.comments TO anon;
GRANT SELECT, INSERT, DELETE ON public.comments TO authenticated;
GRANT ALL ON public.comments TO service_role;
ALTER TABLE public.comments ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Comments are visible to everyone" ON public.comments FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "Members can comment as themselves" ON public.comments FOR INSERT TO authenticated WITH CHECK (author_id = auth.uid());
CREATE POLICY "Members can delete their own comments" ON public.comments FOR DELETE TO authenticated USING (author_id = auth.uid());

CREATE TABLE public.likes (
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  post_id uuid NOT NULL REFERENCES public.posts(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, post_id)
);
GRANT SELECT ON public.likes TO anon;
GRANT SELECT, INSERT, DELETE ON public.likes TO authenticated;
GRANT ALL ON public.likes TO service_role;
ALTER TABLE public.likes ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Like counts are visible to everyone" ON public.likes FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "Members can like as themselves" ON public.likes FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());
CREATE POLICY "Members can remove their own likes" ON public.likes FOR DELETE TO authenticated USING (user_id = auth.uid());

CREATE TABLE public.follows (
  follower_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  followed_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (follower_id, followed_id),
  CONSTRAINT follows_no_self_follow CHECK (follower_id <> followed_id)
);
GRANT SELECT ON public.follows TO anon;
GRANT SELECT, INSERT, DELETE ON public.follows TO authenticated;
GRANT ALL ON public.follows TO service_role;
ALTER TABLE public.follows ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Follow counts are visible to everyone" ON public.follows FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "Members can follow from their own account" ON public.follows FOR INSERT TO authenticated WITH CHECK (follower_id = auth.uid() AND followed_id <> auth.uid());
CREATE POLICY "Members can unfollow from their own account" ON public.follows FOR DELETE TO authenticated USING (follower_id = auth.uid());

CREATE INDEX posts_created_at_idx ON public.posts (created_at DESC);
CREATE INDEX posts_author_id_idx ON public.posts (author_id);
CREATE INDEX comments_post_id_created_at_idx ON public.comments (post_id, created_at);
CREATE INDEX likes_post_id_idx ON public.likes (post_id);
CREATE INDEX follows_followed_id_idx ON public.follows (followed_id);

CREATE OR REPLACE FUNCTION public.create_mini_social_profile()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  requested_username text;
  requested_name text;
BEGIN
  requested_username := lower(regexp_replace(coalesce(new.raw_user_meta_data ->> 'username', ''), '[^a-z0-9_]', '', 'g'));
  IF char_length(requested_username) < 3 THEN
    requested_username := 'member_' || substr(replace(new.id::text, '-', ''), 1, 8);
  END IF;
  requested_username := substr(requested_username, 1, 24);
  requested_name := left(trim(coalesce(new.raw_user_meta_data ->> 'full_name', split_part(coalesce(new.email, ''), '@', 1), 'New member')), 60);
  IF requested_name = '' THEN
    requested_name := 'New member';
  END IF;
  INSERT INTO public.profiles (id, auth_user_id, username, full_name)
  VALUES (new.id, new.id, requested_username, requested_name)
  ON CONFLICT (id) DO NOTHING;
  RETURN new;
END;
$$;
REVOKE ALL ON FUNCTION public.create_mini_social_profile() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER create_mini_social_profile_after_signup
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.create_mini_social_profile();

CREATE POLICY "Social photos can be viewed through signed links" ON storage.objects FOR SELECT TO anon, authenticated USING (bucket_id = 'mini-social-media');
CREATE POLICY "Members can upload photos to their own folder" ON storage.objects FOR INSERT TO authenticated WITH CHECK (bucket_id = 'mini-social-media' AND (storage.foldername(name))[1] = auth.uid()::text);
CREATE POLICY "Members can update photos in their own folder" ON storage.objects FOR UPDATE TO authenticated USING (bucket_id = 'mini-social-media' AND (storage.foldername(name))[1] = auth.uid()::text) WITH CHECK (bucket_id = 'mini-social-media' AND (storage.foldername(name))[1] = auth.uid()::text);
CREATE POLICY "Members can delete photos in their own folder" ON storage.objects FOR DELETE TO authenticated USING (bucket_id = 'mini-social-media' AND (storage.foldername(name))[1] = auth.uid()::text);

INSERT INTO public.profiles (id, auth_user_id, username, full_name, bio, avatar_url) VALUES
  ('11111111-1111-4111-8111-111111111111', NULL, 'mira_wanders', 'Mira Chen', 'Collecting tiny joys, bookstores, and long walks.', NULL),
  ('22222222-2222-4222-8222-222222222222', NULL, 'noor_studio', 'Noor Patel', 'Color, clay, and whatever is blooming.', NULL),
  ('33333333-3333-4333-8333-333333333333', NULL, 'ari_daybook', 'Ari Williams', 'Mostly outside. Always taking the scenic route.', NULL),
  ('44444444-4444-4444-8444-444444444444', NULL, 'lena_grows', 'Lena Rivera', 'A little garden on a little balcony.', NULL);

INSERT INTO public.posts (id, author_id, content, image_url, created_at) VALUES
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '11111111-1111-4111-8111-111111111111', 'The kind of morning that makes you forget to check your phone. ☕', 'demo:brunch', now() - interval '24 minutes'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', '22222222-2222-4222-8222-222222222222', 'Found this little blue vase at the weekend market. It has already become a whole personality.', 'demo:ceramics', now() - interval '2 hours'),
  ('cccccccc-cccc-4ccc-8ccc-cccccccccccc', '33333333-3333-4333-8333-333333333333', 'One more turn down the tiny street. Absolutely worth it.', 'demo:coast', now() - interval '5 hours');

INSERT INTO public.comments (id, post_id, author_id, content, created_at) VALUES
  ('dddddddd-dddd-4ddd-8ddd-dddddddddddd', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '22222222-2222-4222-8222-222222222222', 'This is a perfect morning.', now() - interval '18 minutes'),
  ('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', '44444444-4444-4444-8444-444444444444', 'The color is everything.', now() - interval '90 minutes');

INSERT INTO public.likes (user_id, post_id) VALUES
  ('22222222-2222-4222-8222-222222222222', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'),
  ('33333333-3333-4333-8333-333333333333', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'),
  ('11111111-1111-4111-8111-111111111111', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'),
  ('44444444-4444-4444-8444-444444444444', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'),
  ('22222222-2222-4222-8222-222222222222', 'cccccccc-cccc-4ccc-8ccc-cccccccccccc');

INSERT INTO public.follows (follower_id, followed_id) VALUES
  ('11111111-1111-4111-8111-111111111111', '22222222-2222-4222-8222-222222222222'),
  ('22222222-2222-4222-8222-222222222222', '11111111-1111-4111-8111-111111111111'),
  ('33333333-3333-4333-8333-333333333333', '11111111-1111-4111-8111-111111111111'),
  ('44444444-4444-4444-8444-444444444444', '22222222-2222-4222-8222-222222222222');