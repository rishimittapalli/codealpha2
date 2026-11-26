import { useCallback, useEffect, useMemo, useState, type ChangeEvent, type FormEvent } from "react";
import type { User } from "@supabase/supabase-js";
import {
  Bell,
  Camera,
  Check,
  ChevronDown,
  ChevronUp,
  Compass,
  Heart,
  House,
  ImagePlus,
  LoaderCircle,
  LockKeyhole,
  LogIn,
  LogOut,
  Mail,
  MessageCircle,
  Pencil,
  Plus,
  Search,
  Send,
  Sparkles,
  Trash2,
  UserPlus,
  UserRound,
  UserCheck,
  Users,
} from "lucide-react";
import { formatDistanceToNow } from "date-fns";
import { toast } from "sonner";

import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import {
  loadSocialSnapshot,
  removeSocialImage,
  uploadSocialImage,
  type SocialActivity,
  type SocialPost,
  type SocialProfile,
  type SocialSnapshot,
} from "@/lib/social-data";
import {
  commentSchema,
  getLikeAction,
  isUploadableImage,
  loginSchema,
  postSchema,
  profileSchema,
  registrationSchema,
} from "@/lib/social-rules";

type MainView = "home" | "explore" | "activity" | "profile";
type AuthMode = "login" | "signup";
type ProfileListMode = "posts" | "followers" | "following";
type AuthFields = { fullName: string; username: string; email: string; password: string };
type ProfileFields = { fullName: string; username: string; bio: string };

const emptyAuthFields: AuthFields = { fullName: "", username: "", email: "", password: "" };
const emptyProfileFields: ProfileFields = { fullName: "", username: "", bio: "" };

function useObjectUrl(file: File | null): string | null {
  const [url, setUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!file) {
      setUrl(null);
      return;
    }
    const objectUrl = URL.createObjectURL(file);
    setUrl(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [file]);

  return url;
}

function relativeDate(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "just now" : formatDistanceToNow(date, { addSuffix: true });
}

function ProfileAvatar({ profile, size = "md" }: { profile: SocialProfile; size?: "sm" | "md" | "lg" }) {
  const sizes = { sm: "h-9 w-9", md: "h-11 w-11", lg: "h-24 w-24" };
  const initials = profile.full_name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0] ?? "")
    .join("")
    .toUpperCase();

  return (
    <Avatar className={`${sizes[size]} ring-2 ring-background`}>
      {profile.avatarSrc ? <AvatarImage src={profile.avatarSrc} alt={profile.full_name} /> : null}
      <AvatarFallback className="bg-lilac text-primary font-semibold">{initials || "M"}</AvatarFallback>
    </Avatar>
  );
}

function MemberLink({
  profile,
  onSelect,
  size = "md",
}: {
  profile: SocialProfile;
  onSelect: (profile: SocialProfile) => void;
  size?: "sm" | "md";
}) {
  return (
    <Button
      type="button"
      variant="ghost"
      className="h-auto min-w-0 justify-start gap-3 p-1 text-left"
      onClick={() => onSelect(profile)}
    >
      <ProfileAvatar profile={profile} size={size} />
      <span className="min-w-0">
        <span className="block truncate text-sm font-semibold text-foreground">{profile.full_name}</span>
        <span className="block truncate text-xs text-muted-foreground">@{profile.username}</span>
      </span>
    </Button>
  );
}

function FollowButton({
  profile,
  isBusy,
  onFollow,
}: {
  profile: SocialProfile;
  isBusy: boolean;
  onFollow: (profile: SocialProfile) => void;
}) {
  return (
    <Button
      type="button"
      size="sm"
      variant={profile.isFollowing ? "outline" : "default"}
      disabled={isBusy}
      onClick={() => onFollow(profile)}
      aria-label={`${profile.isFollowing ? "Unfollow" : "Follow"} ${profile.username}`}
    >
      {isBusy ? <LoaderCircle className="animate-spin" /> : profile.isFollowing ? <UserCheck /> : <UserPlus />}
      <span>{profile.isFollowing ? "Following" : "Follow"}</span>
    </Button>
  );
}

function SocialPostCard({
  post,
  currentUserId,
  commentValue,
  commentBusy,
  onOpenProfile,
  onLike,
  onCommentChange,
  onComment,
  onDelete,
  onDeleteComment,
}: {
  post: SocialPost;
  currentUserId: string | null;
  commentValue: string;
  commentBusy: boolean;
  onOpenProfile: (profile: SocialProfile) => void;
  onLike: (post: SocialPost) => void;
  onCommentChange: (postId: string, value: string) => void;
  onComment: (post: SocialPost) => void;
  onDelete: (post: SocialPost) => void;
  onDeleteComment: (commentId: string) => void;
}) {
  const ownsPost = currentUserId === post.author.id;

  return (
    <article className="overflow-hidden rounded-lg border border-border/80 bg-card shadow-sm">
      <header className="flex items-center justify-between gap-3 px-4 py-4 sm:px-5">
        <MemberLink profile={post.author} onSelect={onOpenProfile} size="sm" />
        <div className="flex items-center gap-2">
          <span className="whitespace-nowrap text-xs text-muted-foreground">{relativeDate(post.created_at)}</span>
          {ownsPost ? (
            <Button type="button" variant="ghost" size="icon" aria-label="Delete post" title="Delete post" onClick={() => onDelete(post)}>
              <Trash2 className="text-muted-foreground" />
            </Button>
          ) : null}
        </div>
      </header>

      {post.imageSrc ? (
        <img className="aspect-square w-full object-cover" src={post.imageSrc} alt={post.content || `Photo shared by ${post.author.full_name}`} />
      ) : null}

      <div className="px-4 pb-4 pt-3 sm:px-5">
        {post.content ? <p className="whitespace-pre-wrap text-sm leading-6 text-foreground">{post.content}</p> : null}
        <div className="mt-3 flex items-center gap-2">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className={post.likedByMe ? "text-primary" : "text-muted-foreground"}
            onClick={() => onLike(post)}
            aria-label={post.likedByMe ? "Unlike post" : "Like post"}
          >
            <Heart className={post.likedByMe ? "fill-current" : ""} />
            <span>{post.likeCount}</span>
          </Button>
          <span className="inline-flex items-center gap-2 px-2 text-sm text-muted-foreground">
            <MessageCircle className="h-4 w-4" /> {post.comments.length}
          </span>
          <span className="ml-auto text-xs text-muted-foreground">A little joy, shared.</span>
        </div>

        {post.comments.length ? (
          <div className="mt-2 space-y-2 border-t border-border/70 pt-3">
            {post.comments.map((comment) => (
              <div key={comment.id} className="flex items-start gap-2 text-sm">
                <button
                  type="button"
                  className="shrink-0 font-semibold text-foreground hover:text-primary"
                  onClick={() => onOpenProfile(comment.author)}
                >
                  @{comment.author.username}
                </button>
                <span className="min-w-0 flex-1 break-words text-muted-foreground">{comment.content}</span>
                {currentUserId === comment.author_id ? (
                  <Button type="button" variant="ghost" size="icon" className="h-7 w-7 shrink-0" aria-label="Delete comment" title="Delete comment" onClick={() => onDeleteComment(comment.id)}>
                    <Trash2 className="h-3.5 w-3.5 text-muted-foreground" />
                  </Button>
                ) : null}
              </div>
            ))}
          </div>
        ) : null}

        <form
          className="mt-3 flex items-center gap-2 border-t border-border/70 pt-3"
          onSubmit={(event) => {
            event.preventDefault();
            onComment(post);
          }}
        >
          <Input
            aria-label="Write a comment"
            placeholder="Leave a kind thought…"
            value={commentValue}
            maxLength={500}
            onChange={(event) => onCommentChange(post.id, event.target.value)}
            className="h-10 border-0 bg-muted/60 shadow-none focus-visible:ring-1"
          />
          <Button type="submit" variant="ghost" size="icon" aria-label="Send comment" title="Send comment" disabled={commentBusy || !commentValue.trim()}>
            {commentBusy ? <LoaderCircle className="animate-spin" /> : <Send />}
          </Button>
        </form>
      </div>
    </article>
  );
}

function ActivityRow({ activity, onOpenProfile }: { activity: SocialActivity; onOpenProfile: (profile: SocialProfile) => void }) {
  const label = activity.kind === "post" ? "shared a new post" : activity.kind === "comment" ? "left a comment" : "started following";

  return (
    <div className="flex items-start gap-3 border-b border-border/70 py-4 last:border-0">
      <MemberLink profile={activity.actor} onSelect={onOpenProfile} size="sm" />
      <div className="min-w-0 flex-1 pt-1 text-sm">
        <p className="text-foreground"><span className="font-semibold">{activity.actor.full_name}</span> {label}{activity.targetName ? <> {activity.targetName}</> : null}</p>
        <p className="mt-1 text-xs text-muted-foreground">{relativeDate(activity.createdAt)}</p>
      </div>
      <Sparkles className="mt-2 h-4 w-4 shrink-0 text-primary" />
    </div>
  );
}

export function SocialApp() {
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [snapshot, setSnapshot] = useState<SocialSnapshot | null>(null);
  const [snapshotLoading, setSnapshotLoading] = useState(true);
  const [dataError, setDataError] = useState<string | null>(null);
  const [view, setView] = useState<MainView>("home");
  const [activeProfileId, setActiveProfileId] = useState<string | null>(null);
  const [profileListMode, setProfileListMode] = useState<ProfileListMode>("posts");
  const [searchTerm, setSearchTerm] = useState("");
  const [authMode, setAuthMode] = useState<AuthMode>("signup");
  const [authOpen, setAuthOpen] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [authFields, setAuthFields] = useState<AuthFields>(emptyAuthFields);
  const [profileOpen, setProfileOpen] = useState(false);
  const [profileBusy, setProfileBusy] = useState(false);
  const [profileFields, setProfileFields] = useState<ProfileFields>(emptyProfileFields);
  const [profileFile, setProfileFile] = useState<File | null>(null);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [composerContent, setComposerContent] = useState("");
  const [composerFile, setComposerFile] = useState<File | null>(null);
  const [composerOpen, setComposerOpen] = useState(false);
  const [postBusy, setPostBusy] = useState(false);
  const [commentDrafts, setCommentDrafts] = useState<Record<string, string>>({});
  const [commentBusyId, setCommentBusyId] = useState<string | null>(null);
  const [followBusyId, setFollowBusyId] = useState<string | null>(null);
  const composerPreview = useObjectUrl(composerFile);
  const profilePreview = useObjectUrl(profileFile);
  const composerExpanded = view === "home" && (currentUser ? composerOpen : authReady);

  const refreshSnapshot = useCallback(async () => {
    const next = await loadSocialSnapshot(currentUser?.id ?? null);
    setSnapshot(next);
    setDataError(null);
  }, [currentUser?.id]);

  useEffect(() => {
    let active = true;
    const refreshUser = async () => {
      const { data, error } = await supabase.auth.getUser();
      if (!active) return;
      setCurrentUser(data.user ?? null);
      setAuthReady(true);
      if (error && error.name !== "AuthSessionMissingError") console.error("Could not verify member session", error);
    };

    void refreshUser();
    const { data: authListener } = supabase.auth.onAuthStateChange((event) => {
      if (event === "INITIAL_SESSION" || event === "SIGNED_IN" || event === "SIGNED_OUT" || event === "USER_UPDATED") {
        queueMicrotask(() => void refreshUser());
      }
    });

    return () => {
      active = false;
      authListener.subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    let active = true;
    setSnapshotLoading(true);
    setDataError(null);
    loadSocialSnapshot(currentUser?.id ?? null)
      .then((data) => {
        if (active) setSnapshot(data);
      })
      .catch((error: unknown) => {
        if (active) {
          console.error("Could not load the social feed", error);
          setDataError("The community feed could not be loaded. Please try again.");
        }
      })
      .finally(() => {
        if (active) setSnapshotLoading(false);
      });
    return () => {
      active = false;
    };
  }, [currentUser?.id]);

  const members = snapshot?.profiles ?? [];
  const ownProfile = members.find((profile) => profile.id === currentUser?.id) ?? null;
  const activeProfile = members.find((profile) => profile.id === activeProfileId) ?? ownProfile;
  const memberMap = useMemo(() => new Map(members.map((profile) => [profile.id, profile])), [members]);
  const suggestedMembers = members
    .filter((profile) => profile.id !== currentUser?.id && !profile.isFollowing)
    .slice(0, 4);
  const matchingMembers = members.filter((profile) => {
    const search = searchTerm.trim().toLowerCase();
    return !search || profile.username.toLowerCase().includes(search) || profile.full_name.toLowerCase().includes(search);
  });
  const visiblePosts = (snapshot?.posts ?? []).filter((post) => {
    if (view === "profile" && activeProfile) return post.author_id === activeProfile.id;
    if (view === "explore" && searchTerm.trim()) {
      const search = searchTerm.trim().toLowerCase();
      return post.content.toLowerCase().includes(search) || post.author.username.toLowerCase().includes(search) || post.author.full_name.toLowerCase().includes(search);
    }
    return true;
  });

  const openAuth = (mode: AuthMode = "signup") => {
    setAuthMode(mode);
    setAuthError(null);
    setAuthNotice(null);
    setAuthOpen(true);
  };

  const ensureMember = () => {
    if (currentUser) return true;
    openAuth("login");
    toast.info("Sign in to join the conversation.");
    return false;
  };

  const openProfile = (profile: SocialProfile) => {
    setActiveProfileId(profile.id);
    setProfileListMode("posts");
    setView("profile");
  };

  const handleAuthSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setAuthError(null);
    setAuthNotice(null);

    if (authMode === "signup") {
      const validation = registrationSchema.safeParse(authFields);
      if (!validation.success) {
        setAuthError(validation.error.issues[0]?.message ?? "Check your details and try again.");
        return;
      }
      setAuthBusy(true);
      try {
        const { data, error } = await supabase.auth.signUp({
          email: validation.data.email,
          password: validation.data.password,
          options: {
            emailRedirectTo: window.location.origin,
            data: { username: validation.data.username, full_name: validation.data.fullName },
          },
        });
        if (error) throw error;
        if (data.session) {
          setAuthOpen(false);
          toast.success("Your account is ready. Welcome in!");
        } else {
          setAuthNotice("Check your email to confirm your account, then come back to sign in.");
        }
      } catch (error) {
        setAuthError(error instanceof Error ? error.message : "We could not create your account.");
      } finally {
        setAuthBusy(false);
      }
      return;
    }

    const validation = loginSchema.safeParse(authFields);
    if (!validation.success) {
      setAuthError(validation.error.issues[0]?.message ?? "Enter your email and password.");
      return;
    }
    setAuthBusy(true);
    try {
      const { error } = await supabase.auth.signInWithPassword(validation.data);
      if (error) throw error;
      setAuthOpen(false);
      setAuthFields(emptyAuthFields);
      toast.success("You’re back in the community.");
    } catch (error) {
      setAuthError(error instanceof Error ? error.message : "We could not sign you in.");
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSignOut = async () => {
    const { error } = await supabase.auth.signOut();
    if (error) {
      toast.error(error.message);
      return;
    }
    setView("home");
    setActiveProfileId(null);
    toast.success("You’re signed out.");
  };

  const chooseImage = (event: ChangeEvent<HTMLInputElement>, target: "post" | "profile") => {
    const file = event.target.files?.[0] ?? null;
    event.target.value = "";
    if (!file) return;
    if (!isUploadableImage(file)) {
      toast.error("Choose a JPG, PNG, WebP, or GIF image up to 8 MB.");
      return;
    }
    if (target === "post") setComposerFile(file);
    else setProfileFile(file);
  };

  const handleCreatePost = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!ensureMember()) return;
    const validation = postSchema.safeParse({ content: composerContent, imageUrl: composerFile ? "upload" : null });
    if (!validation.success) {
      toast.error(validation.error.issues[0]?.message ?? "Add a thought or photo first.");
      return;
    }
    setPostBusy(true);
    let imagePath: string | null = null;
    try {
      if (composerFile && currentUser) imagePath = await uploadSocialImage(composerFile, currentUser.id);
      const { error } = await supabase.from("posts").insert({
        author_id: currentUser?.id ?? "",
        content: validation.data.content,
        image_url: imagePath,
      });
      if (error) throw error;
      setComposerContent("");
      setComposerFile(null);
      await refreshSnapshot();
      toast.success("Your post is in the feed.");
    } catch (error) {
      if (imagePath) await removeSocialImage(imagePath).catch(() => undefined);
      toast.error(error instanceof Error ? error.message : "Your post could not be shared.");
    } finally {
      setPostBusy(false);
    }
  };

  const handleLike = async (post: SocialPost) => {
    if (!ensureMember() || !currentUser) return;
    const action = getLikeAction(post.likedByMe);
    const query = action === "insert"
      ? supabase.from("likes").upsert({ user_id: currentUser.id, post_id: post.id }, { onConflict: "user_id,post_id", ignoreDuplicates: true })
      : supabase.from("likes").delete().eq("user_id", currentUser.id).eq("post_id", post.id);
    const { error } = await query;
    if (error) toast.error(error.message);
    else await refreshSnapshot();
  };

  const handleComment = async (post: SocialPost) => {
    if (!ensureMember() || !currentUser) return;
    const text = commentDrafts[post.id] ?? "";
    const validation = commentSchema.safeParse(text);
    if (!validation.success) {
      toast.error(validation.error.issues[0]?.message ?? "Write a comment first.");
      return;
    }
    setCommentBusyId(post.id);
    try {
      const { error } = await supabase.from("comments").insert({ post_id: post.id, author_id: currentUser.id, content: validation.data });
      if (error) throw error;
      setCommentDrafts((drafts) => ({ ...drafts, [post.id]: "" }));
      await refreshSnapshot();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Your comment could not be shared.");
    } finally {
      setCommentBusyId(null);
    }
  };

  const handleDeleteComment = async (commentId: string) => {
    if (!ensureMember() || !currentUser) return;
    const { error } = await supabase.from("comments").delete().eq("id", commentId).eq("author_id", currentUser.id);
    if (error) toast.error(error.message);
    else await refreshSnapshot();
  };

  const handleDeletePost = async (post: SocialPost) => {
    if (!ensureMember() || !currentUser) return;
    const { error } = await supabase.from("posts").delete().eq("id", post.id).eq("author_id", currentUser.id);
    if (error) {
      toast.error(error.message);
      return;
    }
    await removeSocialImage(post.image_url).catch(() => undefined);
    await refreshSnapshot();
    toast.success("Post deleted.");
  };

  const handleFollow = async (profile: SocialProfile) => {
    if (!ensureMember() || !currentUser || profile.id === currentUser.id) return;
    setFollowBusyId(profile.id);
    try {
      const result = profile.isFollowing
        ? await supabase.from("follows").delete().eq("follower_id", currentUser.id).eq("followed_id", profile.id)
        : await supabase.from("follows").upsert({ follower_id: currentUser.id, followed_id: profile.id }, { onConflict: "follower_id,followed_id", ignoreDuplicates: true });
      if (result.error) throw result.error;
      await refreshSnapshot();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "That follow could not be updated.");
    } finally {
      setFollowBusyId(null);
    }
  };

  const openProfileEditor = () => {
    if (!ownProfile) return;
    setProfileFields({ fullName: ownProfile.full_name, username: ownProfile.username, bio: ownProfile.bio });
    setProfileFile(null);
    setProfileError(null);
    setProfileOpen(true);
  };

  const handleProfileSave = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!ensureMember() || !currentUser || !ownProfile) return;
    const validation = profileSchema.safeParse(profileFields);
    if (!validation.success) {
      setProfileError(validation.error.issues[0]?.message ?? "Check your profile details.");
      return;
    }
    setProfileBusy(true);
    try {
      let avatarPath = ownProfile.avatar_url;
      if (profileFile) avatarPath = await uploadSocialImage(profileFile, currentUser.id);
      const { error } = await supabase.from("profiles").update({
        full_name: validation.data.fullName,
        username: validation.data.username,
        bio: validation.data.bio,
        avatar_url: avatarPath,
      }).eq("id", currentUser.id);
      if (error) throw error;
      if (profileFile && ownProfile.avatar_url && ownProfile.avatar_url !== avatarPath) {
        await removeSocialImage(ownProfile.avatar_url).catch(() => undefined);
      }
      await refreshSnapshot();
      setProfileOpen(false);
      toast.success("Your profile is updated.");
    } catch (error) {
      setProfileError(error instanceof Error ? error.message : "Your profile could not be updated.");
    } finally {
      setProfileBusy(false);
    }
  };

  const navItems: { id: MainView; label: string; icon: typeof House }[] = [
    { id: "home", label: "Home", icon: House },
    { id: "explore", label: "Explore", icon: Compass },
    { id: "activity", label: "Activity", icon: Bell },
    { id: "profile", label: "My profile", icon: UserRound },
  ];

  const changeView = (nextView: MainView) => {
    if (nextView === "profile" && !currentUser) {
      openAuth("login");
      return;
    }
    setView(nextView);
    if (nextView === "profile" && currentUser) setActiveProfileId(currentUser.id);
    if (nextView !== "profile") setActiveProfileId(null);
    if (nextView === "profile") setProfileListMode("posts");
  };

  const openComposer = () => {
    setComposerOpen(true);
    window.requestAnimationFrame(() => document.getElementById("post-composer")?.focus());
  };

  return (
    <div className="min-h-screen bg-canvas text-foreground">
      <div className="mx-auto grid min-h-screen max-w-[1440px] grid-cols-1 lg:grid-cols-[220px_minmax(0,1fr)] xl:grid-cols-[220px_minmax(0,1fr)_290px]">
        <aside className="sticky top-0 z-30 hidden h-screen flex-col border-r border-border/70 bg-card px-5 py-6 lg:flex">
          <button type="button" className="mb-10 flex items-center gap-3 text-left" onClick={() => changeView("home")} aria-label="SocialSphere home">
            <span className="flex h-11 w-11 items-center justify-center rounded-lg bg-lilac text-primary text-lg font-bold">SS</span>
            <span><span className="block font-serif text-lg font-semibold leading-tight">SocialSphere</span><span className="text-xs text-muted-foreground">a little corner of good</span></span>
          </button>

          <nav className="space-y-1" aria-label="Main navigation">
            {navItems.map(({ id, label, icon: Icon }) => (
              <Button key={id} type="button" variant={view === id ? "secondary" : "ghost"} className={`w-full justify-start ${view === id ? "bg-lilac text-foreground" : "text-muted-foreground"}`} onClick={() => changeView(id)}>
                <Icon /> {label}
              </Button>
            ))}
          </nav>

          <div className="mt-8 rounded-lg bg-sage p-4">
            <Sparkles className="h-5 w-5 text-foreground" />
            <p className="mt-3 font-serif text-base font-semibold">Small moments count.</p>
            <p className="mt-1 text-xs leading-5 text-muted-foreground">Share the things you want to remember.</p>
          </div>

          <div className="mt-auto border-t border-border/70 pt-4">
            {currentUser && ownProfile ? (
              <div className="flex items-center justify-between gap-2">
                <MemberLink profile={ownProfile} onSelect={openProfile} size="sm" />
                <Button type="button" variant="ghost" size="icon" onClick={() => void handleSignOut()} aria-label="Sign out" title="Sign out"><LogOut /></Button>
              </div>
            ) : (
              <Button type="button" className="w-full" onClick={() => openAuth("signup")}><LogIn /> Join the community</Button>
            )}
          </div>
        </aside>

        <div className="min-w-0">
          <header className="sticky top-0 z-20 flex h-[72px] items-center justify-between gap-3 border-b border-border/70 bg-card/95 px-4 backdrop-blur sm:px-6">
            <button type="button" className="flex shrink-0 items-center gap-2 text-left lg:hidden" onClick={() => changeView("home")} aria-label="SocialSphere home">
              <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-lilac font-bold text-primary">SS</span>
              <span className="font-serif font-semibold">SocialSphere</span>
            </button>
            <label className="relative hidden min-w-0 max-w-sm flex-1 sm:block">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                aria-label="Search people and posts"
                placeholder="Find a person or a little joy…"
                value={searchTerm}
                onChange={(event) => {
                  setSearchTerm(event.target.value);
                  if (event.target.value) setView("explore");
                }}
                className="h-10 rounded-md border-0 bg-muted/70 pl-9 shadow-none"
              />
            </label>
            <div className="ml-auto flex items-center gap-2">
              {currentUser && ownProfile ? (
                <>
                  <Button type="button" variant="ghost" size="icon" onClick={() => changeView("activity")} aria-label="Activity" title="Activity"><Bell /></Button>
                  <Button type="button" variant="ghost" className="h-auto gap-2 p-1" onClick={() => openProfile(ownProfile)}>
                    <ProfileAvatar profile={ownProfile} size="sm" />
                    <span className="hidden text-sm font-semibold sm:inline">{ownProfile.full_name}</span>
                  </Button>
                </>
              ) : (
                <>
                  <Button type="button" variant="ghost" className="hidden sm:inline-flex" onClick={() => openAuth("login")}>Sign in</Button>
                  <Button type="button" size="sm" onClick={() => openAuth("signup")}>Join <span className="hidden sm:inline">SocialSphere</span><Plus /></Button>
                </>
              )}
            </div>
          </header>

          <div className="mx-auto grid max-w-[1120px] grid-cols-1 gap-8 px-4 pb-24 pt-6 sm:px-6 xl:grid-cols-[minmax(0,660px)_280px] xl:gap-10 xl:px-8">
            <main className="min-w-0">
              <div className="mb-5 flex items-end justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold uppercase text-primary">A little more connected</p>
                  <h1 className="mt-1 font-serif text-3xl font-semibold">
                    {view === "activity" ? "Your community" : view === "explore" ? "Find your people" : view === "profile" ? activeProfile?.full_name ?? "Your profile" : "Good things, lately."}
                  </h1>
                </div>
                {view !== "profile" || activeProfile?.id === currentUser?.id ? (
                  currentUser ? (
                  <Button
                    type="button"
                    size="sm"
                    className="gap-2 whitespace-nowrap"
                    aria-expanded={view === "home" && composerOpen}
                    aria-controls="post-composer-section"
                    onClick={() => {
                      if (view !== "home") {
                        changeView("home");
                        openComposer();
                        return;
                      }
                      if (composerOpen) {
                        setComposerOpen(false);
                        return;
                      }
                      openComposer();
                    }}
                  >
                    <span>Share a moment</span>
                    {view === "home" && composerOpen ? (
                      <ChevronUp className="h-4 w-4 shrink-0" aria-hidden="true" />
                    ) : (
                      <ChevronDown className="h-4 w-4 shrink-0" aria-hidden="true" />
                    )}
                  </Button>
                  ) : null
                ) : null}
              </div>

              {view === "home" ? (
                <div className="mb-5 flex gap-3 overflow-x-auto border-b border-border/70 pb-4" aria-label="Community members">
                  {members.slice(0, 8).map((profile, index) => (
                    <button key={profile.id} type="button" className="flex w-[72px] shrink-0 flex-col items-center gap-1.5 text-center" onClick={() => openProfile(profile)}>
                      <span className={`rounded-full p-0.5 ${index % 3 === 1 ? "bg-sage" : index % 3 === 2 ? "bg-peach" : "bg-lilac"}`}><ProfileAvatar profile={profile} size="sm" /></span>
                      <span className="max-w-full truncate text-[11px] text-muted-foreground">{profile.username}</span>
                    </button>
                  ))}
                </div>
              ) : null}

              <div
                id="post-composer-section"
                className={`grid overflow-hidden transition-[grid-template-rows,opacity] duration-300 ease-in-out motion-reduce:transition-none ${composerExpanded ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"}`}
                aria-hidden={!composerExpanded}
                inert={!composerExpanded}
              >
                <div className="min-h-0 overflow-hidden">
                  <form className="mb-6 rounded-lg border border-border/80 bg-card p-4 shadow-sm sm:p-5" onSubmit={(event) => void handleCreatePost(event)}>
                  <div className="flex items-start gap-3">
                    {ownProfile ? <ProfileAvatar profile={ownProfile} size="sm" /> : <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-lilac text-primary"><UserRound className="h-4 w-4" /></span>}
                    <div className="min-w-0 flex-1">
                      <Textarea
                        id="post-composer"
                        aria-label="Write a post"
                        placeholder={currentUser ? "What’s one good thing from today?" : "Sign in to share a moment with the community…"}
                        value={composerContent}
                        onChange={(event) => setComposerContent(event.target.value)}
                        onFocus={() => { if (!currentUser) openAuth("login"); }}
                        maxLength={2000}
                        rows={3}
                        className="resize-y border-0 bg-transparent px-0 text-base shadow-none focus-visible:ring-0"
                      />
                      {composerPreview ? (
                        <div className="relative mt-3 max-w-[220px] overflow-hidden rounded-lg">
                          <img src={composerPreview} alt="Selected post preview" className="aspect-square w-full object-cover" />
                          <Button type="button" variant="secondary" size="icon" className="absolute right-2 top-2" onClick={() => setComposerFile(null)} aria-label="Remove selected photo"><Trash2 /></Button>
                        </div>
                      ) : null}
                      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-border/70 pt-3">
                        <label className="inline-flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground">
                          <ImagePlus className="h-4 w-4" /> Photo
                          <input className="sr-only" type="file" accept="image/jpeg,image/png,image/webp,image/gif" onChange={(event) => chooseImage(event, "post")} aria-label="Choose a photo" />
                        </label>
                        <div className="flex items-center gap-3">
                          <span className="text-xs text-muted-foreground">{composerContent.length}/2000</span>
                          <Button type="submit" size="sm" disabled={postBusy}>
                            {postBusy ? <LoaderCircle className="animate-spin" /> : <Send />} Share
                          </Button>
                        </div>
                      </div>
                    </div>
                  </div>
                  </form>
                </div>
              </div>

              {view === "profile" && activeProfile ? (
                <section className="mb-6 rounded-lg border border-border/80 bg-card p-5 shadow-sm sm:p-7">
                  <div className="flex flex-wrap items-start gap-4 sm:gap-6">
                    <ProfileAvatar profile={activeProfile} size="lg" />
                    <div className="min-w-0 flex-1 pt-1">
                      <div className="flex flex-wrap items-center gap-3">
                        <h2 className="font-serif text-2xl font-semibold">{activeProfile.full_name}</h2>
                        {activeProfile.id === currentUser?.id ? (
                          <Button type="button" variant="outline" size="sm" onClick={openProfileEditor}><Pencil /> Edit profile</Button>
                        ) : (
                          <FollowButton profile={activeProfile} isBusy={followBusyId === activeProfile.id} onFollow={(profile) => void handleFollow(profile)} />
                        )}
                      </div>
                      <p className="mt-1 text-sm text-muted-foreground">@{activeProfile.username}</p>
                      {activeProfile.bio ? <p className="mt-3 max-w-lg text-sm leading-6">{activeProfile.bio}</p> : null}
                      <div className="mt-4 flex flex-wrap gap-5 text-sm">
                        <span><strong>{activeProfile.followerCount}</strong> <span className="text-muted-foreground">followers</span></span>
                        <span><strong>{activeProfile.followingCount}</strong> <span className="text-muted-foreground">following</span></span>
                        <span><strong>{(snapshot?.posts ?? []).filter((post) => post.author_id === activeProfile.id).length}</strong> <span className="text-muted-foreground">posts</span></span>
                      </div>
                    </div>
                  </div>
                  <div className="mt-6 flex gap-2 border-b border-border/70">
                    {(["posts", "followers", "following"] as const).map((tab) => (
                      <Button key={tab} type="button" variant="ghost" className={`rounded-none border-b-2 px-3 capitalize ${profileListMode === tab ? "border-primary text-foreground" : "border-transparent text-muted-foreground"}`} onClick={() => setProfileListMode(tab)}>{tab}</Button>
                    ))}
                  </div>
                </section>
              ) : null}

              {view === "profile" && profileListMode !== "posts" && activeProfile ? (
                <section className="space-y-2" aria-label={profileListMode}>
                  {(snapshot?.follows ?? [])
                    .filter((follow) => profileListMode === "followers" ? follow.followed_id === activeProfile.id : follow.follower_id === activeProfile.id)
                    .map((follow) => memberMap.get(profileListMode === "followers" ? follow.follower_id : follow.followed_id))
                    .filter((profile): profile is SocialProfile => profile !== undefined)
                    .map((profile) => (
                      <div key={profile.id} className="flex items-center justify-between gap-3 rounded-lg border border-border/80 bg-card p-3">
                        <MemberLink profile={profile} onSelect={openProfile} size="sm" />
                        {profile.id !== currentUser?.id ? <FollowButton profile={profile} isBusy={followBusyId === profile.id} onFollow={(target) => void handleFollow(target)} /> : null}
                      </div>
                    ))}
                  {(snapshot?.follows ?? []).filter((follow) => profileListMode === "followers" ? follow.followed_id === activeProfile.id : follow.follower_id === activeProfile.id).length === 0 ? (
                    <p className="py-10 text-center text-sm text-muted-foreground">No {profileListMode} yet.</p>
                  ) : null}
                </section>
              ) : null}

              {view === "explore" ? (
                <section className="mb-6" aria-label="People to discover">
                  <div className="mb-3 flex items-center justify-between">
                    <h2 className="font-serif text-xl font-semibold">People in the neighborhood</h2>
                    <span className="text-xs text-muted-foreground">{matchingMembers.length} members</span>
                  </div>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {matchingMembers.filter((profile) => profile.id !== currentUser?.id).map((profile) => (
                      <div key={profile.id} className="flex items-center justify-between gap-2 rounded-lg border border-border/80 bg-card p-3">
                        <MemberLink profile={profile} onSelect={openProfile} size="sm" />
                        <FollowButton profile={profile} isBusy={followBusyId === profile.id} onFollow={(target) => void handleFollow(target)} />
                      </div>
                    ))}
                  </div>
                </section>
              ) : null}

              {view === "activity" ? (
                <section className="rounded-lg border border-border/80 bg-card px-4 shadow-sm sm:px-5">
                  <div className="flex items-center gap-2 border-b border-border/70 py-4">
                    <span className="flex h-9 w-9 items-center justify-center rounded-full bg-peach"><Sparkles className="h-4 w-4" /></span>
                    <div><h2 className="font-semibold">Recent little moments</h2><p className="text-xs text-muted-foreground">New posts, comments, and connections</p></div>
                  </div>
                  {(snapshot?.activity ?? []).map((item) => <ActivityRow key={item.id} activity={item} onOpenProfile={openProfile} />)}
                  {!snapshot?.activity.length ? <p className="py-8 text-center text-sm text-muted-foreground">Activity will show up here as the community grows.</p> : null}
                </section>
              ) : null}

              {view !== "activity" && (view !== "profile" || profileListMode === "posts") ? (
                <section className="space-y-5" aria-label={view === "profile" ? "Member posts" : "Community feed"}>
                  {view === "explore" ? <h2 className="font-serif text-xl font-semibold">A few things people shared</h2> : null}
                  {snapshotLoading ? (
                    <div className="rounded-lg border border-border/80 bg-card px-5 py-10 text-center text-sm text-muted-foreground"><LoaderCircle className="mx-auto mb-3 h-5 w-5 animate-spin text-primary" />Opening the community…</div>
                  ) : dataError ? (
                    <div className="rounded-lg border border-border/80 bg-card px-5 py-10 text-center">
                      <p className="text-sm text-muted-foreground">{dataError}</p>
                      <Button type="button" variant="outline" className="mt-3" onClick={() => void refreshSnapshot()}>Try again</Button>
                    </div>
                  ) : visiblePosts.length ? (
                    visiblePosts.map((post) => (
                      <SocialPostCard
                        key={post.id}
                        post={post}
                        currentUserId={currentUser?.id ?? null}
                        commentValue={commentDrafts[post.id] ?? ""}
                        commentBusy={commentBusyId === post.id}
                        onOpenProfile={openProfile}
                        onLike={(target) => void handleLike(target)}
                        onCommentChange={(postId, value) => setCommentDrafts((drafts) => ({ ...drafts, [postId]: value }))}
                        onComment={(target) => void handleComment(target)}
                        onDelete={(target) => void handleDeletePost(target)}
                        onDeleteComment={(commentId) => void handleDeleteComment(commentId)}
                      />
                    ))
                  ) : (
                    <div className="rounded-lg border border-border/80 bg-card px-5 py-12 text-center">
                      <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-lilac text-primary"><ImagePlus /></span>
                      <p className="mt-4 font-serif text-xl font-semibold">A fresh page.</p>
                      <p className="mt-1 text-sm text-muted-foreground">{view === "profile" ? "This member hasn’t shared a post yet." : "No posts match that search just yet."}</p>
                    </div>
                  )}
                </section>
              ) : null}
            </main>

            <aside className="hidden min-w-0 xl:block">
              <div className="sticky top-[96px] space-y-7">
                {currentUser && ownProfile ? (
                  <section className="border-b border-border/70 pb-6">
                    <div className="flex items-center justify-between">
                      <MemberLink profile={ownProfile} onSelect={openProfile} />
                      <Button type="button" variant="ghost" size="icon" onClick={openProfileEditor} aria-label="Edit profile" title="Edit profile"><Pencil /></Button>
                    </div>
                    <p className="mt-4 text-sm leading-6 text-muted-foreground">{ownProfile.bio || "Add a few words about yourself."}</p>
                    <div className="mt-4 flex gap-5 text-xs text-muted-foreground"><span><strong className="text-foreground">{ownProfile.followerCount}</strong> followers</span><span><strong className="text-foreground">{ownProfile.followingCount}</strong> following</span></div>
                  </section>
                ) : (
                  <section className="rounded-lg bg-lilac p-5">
                    <p className="font-serif text-lg font-semibold">Your people are here.</p>
                    <p className="mt-2 text-sm leading-6 text-muted-foreground">Make an account to share photos, leave kind comments, and follow along.</p>
                    <Button type="button" className="mt-4 w-full" onClick={() => openAuth("signup")}>Join the community</Button>
                  </section>
                )}

                <section>
                  <div className="mb-3 flex items-center justify-between">
                    <h2 className="text-sm font-semibold text-muted-foreground">People to follow</h2>
                    <Button type="button" variant="ghost" size="sm" className="text-primary" onClick={() => changeView("explore")}>Explore</Button>
                  </div>
                  <div className="space-y-4">
                    {suggestedMembers.map((profile) => (
                      <div key={profile.id} className="flex items-center justify-between gap-2">
                        <MemberLink profile={profile} onSelect={openProfile} size="sm" />
                        <Button type="button" variant="ghost" size="icon" className="shrink-0 text-primary" aria-label={`Follow ${profile.username}`} onClick={() => void handleFollow(profile)}>
                          <UserPlus />
                        </Button>
                      </div>
                    ))}
                    {!suggestedMembers.length ? <p className="text-sm text-muted-foreground">You’re following everyone here.</p> : null}
                  </div>
                </section>

                <section className="border-t border-border/70 pt-5">
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-semibold text-muted-foreground">A little activity</h2>
                    <Button type="button" variant="ghost" size="icon" onClick={() => changeView("activity")} aria-label="See all activity"><Bell /></Button>
                  </div>
                  <div className="mt-2">
                    {(snapshot?.activity ?? []).slice(0, 3).map((item) => (
                      <div key={item.id} className="flex gap-2 border-b border-border/70 py-3 last:border-0">
                        <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-peach"><Sparkles className="h-3.5 w-3.5" /></span>
                        <p className="min-w-0 text-xs leading-5 text-muted-foreground"><span className="font-semibold text-foreground">{item.actor.full_name}</span> {item.detail} · {relativeDate(item.createdAt)}</p>
                      </div>
                    ))}
                  </div>
                </section>
              </div>
            </aside>
          </div>
        </div>
      </div>

      <nav className="fixed inset-x-0 bottom-0 z-40 flex justify-around border-t border-border/70 bg-card/95 px-2 py-2 backdrop-blur lg:hidden" aria-label="Mobile navigation">
        {navItems.map(({ id, label, icon: Icon }) => (
          <Button key={id} type="button" variant="ghost" className={`h-auto min-w-0 flex-col gap-1 px-3 py-1.5 text-[10px] ${view === id ? "text-primary" : "text-muted-foreground"}`} onClick={() => changeView(id)} aria-label={label}>
            <Icon className="h-5 w-5" /><span>{label}</span>
          </Button>
        ))}
      </nav>

      <Dialog open={authOpen} onOpenChange={setAuthOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="font-serif text-2xl">{authMode === "signup" ? "Join SocialSphere" : "Welcome back to SocialSphere"}</DialogTitle>
            <DialogDescription>{authMode === "signup" ? "Create your place in this little community." : "Your community has saved you a seat."}</DialogDescription>
          </DialogHeader>
          <div className="flex border-b border-border/70">
            {(["signup", "login"] as const).map((mode) => (
              <Button key={mode} type="button" variant="ghost" className={`flex-1 rounded-none border-b-2 capitalize ${authMode === mode ? "border-primary text-foreground" : "border-transparent text-muted-foreground"}`} onClick={() => { setAuthMode(mode); setAuthError(null); setAuthNotice(null); }}>{mode === "signup" ? "Create account" : "Sign in"}</Button>
            ))}
          </div>
          <form className="space-y-4" onSubmit={(event) => void handleAuthSubmit(event)}>
            {authMode === "signup" ? (
              <>
                <label className="block space-y-1.5 text-sm font-medium">Your name<Input autoComplete="name" value={authFields.fullName} onChange={(event) => setAuthFields((fields) => ({ ...fields, fullName: event.target.value }))} placeholder="Mira Chen" /></label>
                <label className="block space-y-1.5 text-sm font-medium">Username<div className="relative"><span className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground">@</span><Input autoComplete="username" value={authFields.username} onChange={(event) => setAuthFields((fields) => ({ ...fields, username: event.target.value.toLowerCase() }))} placeholder="mira_wanders" className="pl-8" /></div></label>
              </>
            ) : null}
            <label className="block space-y-1.5 text-sm font-medium">Email<div className="relative"><Mail className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" /><Input type="email" autoComplete="email" value={authFields.email} onChange={(event) => setAuthFields((fields) => ({ ...fields, email: event.target.value }))} placeholder="you@example.com" className="pl-9" /></div></label>
            <label className="block space-y-1.5 text-sm font-medium">Password<div className="relative"><LockKeyhole className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" /><Input type="password" autoComplete={authMode === "signup" ? "new-password" : "current-password"} value={authFields.password} onChange={(event) => setAuthFields((fields) => ({ ...fields, password: event.target.value }))} placeholder={authMode === "signup" ? "At least 8 characters" : "Your password"} className="pl-9" /></div></label>
            {authError ? <p role="alert" className="text-sm text-destructive">{authError}</p> : null}
            {authNotice ? <p role="status" className="rounded-md bg-sage px-3 py-2 text-sm">{authNotice}</p> : null}
            <Button type="submit" className="w-full" disabled={authBusy}>{authBusy ? <LoaderCircle className="animate-spin" /> : null}{authMode === "signup" ? "Create account" : "Sign in"}</Button>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={profileOpen} onOpenChange={setProfileOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="font-serif text-2xl">Make it yours.</DialogTitle>
            <DialogDescription>Update the details your community sees.</DialogDescription>
          </DialogHeader>
          <form className="space-y-4" onSubmit={(event) => void handleProfileSave(event)}>
            <label className="inline-flex cursor-pointer items-center gap-3 rounded-md border border-border px-3 py-2 text-sm font-medium hover:bg-accent">
              {profilePreview ? <img src={profilePreview} alt="New profile photo preview" className="h-12 w-12 rounded-full object-cover" /> : ownProfile ? <ProfileAvatar profile={ownProfile} size="sm" /> : <span className="flex h-9 w-9 items-center justify-center rounded-full bg-lilac"><Camera className="h-4 w-4" /></span>}
              <span>Choose a profile photo</span>
              <input type="file" className="sr-only" accept="image/jpeg,image/png,image/webp,image/gif" onChange={(event) => chooseImage(event, "profile")} aria-label="Choose a profile photo" />
            </label>
            <label className="block space-y-1.5 text-sm font-medium">Name<Input value={profileFields.fullName} onChange={(event) => setProfileFields((fields) => ({ ...fields, fullName: event.target.value }))} maxLength={60} /></label>
            <label className="block space-y-1.5 text-sm font-medium">Username<div className="relative"><span className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground">@</span><Input value={profileFields.username} onChange={(event) => setProfileFields((fields) => ({ ...fields, username: event.target.value.toLowerCase() }))} maxLength={24} className="pl-8" /></div></label>
            <label className="block space-y-1.5 text-sm font-medium">Bio<Textarea value={profileFields.bio} onChange={(event) => setProfileFields((fields) => ({ ...fields, bio: event.target.value }))} rows={3} maxLength={160} placeholder="A few things you love…" /></label>
            {profileError ? <p role="alert" className="text-sm text-destructive">{profileError}</p> : null}
            <div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={() => setProfileOpen(false)}>Cancel</Button><Button type="submit" disabled={profileBusy}>{profileBusy ? <LoaderCircle className="animate-spin" /> : <Check />} Save profile</Button></div>
          </form>
        </DialogContent>
      </Dialog>

      {!authReady ? <span className="sr-only">Checking your sign-in status</span> : null}
    </div>
  );
}