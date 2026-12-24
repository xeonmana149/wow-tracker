// Reactions to activity posts (2026-12-24). One per person per post.
export const EMOJI = ["🔥", "👏", "😂", "😮", "💀"] as const;
export type Emoji = (typeof EMOJI)[number];
export const EMOJI_NAME: Record<Emoji, string> = { "🔥": "Fire", "👏": "Well done", "😂": "Funny", "😮": "Wow", "💀": "Dead" };
export type PostReaction = { by: string; name: string; e: Emoji };
export type Challenged = { id: string; name: string; text: string; end: number };
export type SocialView = {
  me: string;
  canReact: boolean;
  posts: Record<string, PostReaction[]>;
  toMe: { names: string[]; last: number } | null; // on the visitor's own posts lately
  challenges: Challenged[]; // waiting on the visitor
  awards: string | null; // the week whose awards they haven't voted on
};
