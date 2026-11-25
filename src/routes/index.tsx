import { createFileRoute } from "@tanstack/react-router";

import { SocialApp } from "@/components/social/social-app";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "SocialSphere — A little corner of good" },
      { name: "description", content: "Share small moments, meet kind people, and keep up with your community on SocialSphere." },
      { property: "og:title", content: "SocialSphere — A little corner of good" },
      { property: "og:description", content: "Share small moments, meet kind people, and keep up with your community on SocialSphere." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: SocialApp,
});
