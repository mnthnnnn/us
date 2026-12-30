import type { AndroidSymbol, SFSymbol } from "expo-symbols";

export const tabs = [
  {
    name: "index",
    title: "Home",
    sf: "house" as SFSymbol,
    sfActive: "house.fill" as SFSymbol,
    md: "home" as AndroidSymbol,
  },
  {
    name: "days",
    title: "Heartbeats",
    sf: "heart" as SFSymbol,
    sfActive: "heart.fill" as SFSymbol,
    md: "favorite" as AndroidSymbol,
  },
  {
    name: "chat",
    title: "Chat",
    sf: "bubble" as SFSymbol,
    sfActive: "bubble.fill" as SFSymbol,
    md: "chat_bubble" as AndroidSymbol,
  },
  {
    name: "memories",
    title: "Memories",
    sf: "photo.on.rectangle" as SFSymbol,
    sfActive: "photo.fill.on.rectangle.fill" as SFSymbol,
    md: "photo_library" as AndroidSymbol,
  },
  {
    name: "us",
    title: "Us",
    sf: "person.2" as SFSymbol,
    sfActive: "person.2.fill" as SFSymbol,
    md: "group" as AndroidSymbol,
  },
] as const;

export const tabAccent = "#FFF6EA";
export const tabAccentTint = "rgba(255, 196, 107, 0.18)";
