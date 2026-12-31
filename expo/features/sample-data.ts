export type ViewerRole = "manthan" | "saee";

export type PromptCategory = "thoughtful" | "memory" | "appreciation" | "fun" | "future";

export type PresenceOption = "Available" | "Up for a call" | "Busy" | "Sleeping" | "Hidden";

export type LittleExpiry = "24h" | "48h" | "keep";

export type MemoryImageKey = "saee" | "manthan" | "memory";

export type WarmReaction = "Warmth" | "Smile" | "Held close";
export type ChatReaction = WarmReaction | "❤️" | "😂" | "🥹" | "😍" | "🙏" | "👍";

export type MoodTone = "Calm" | "Warm" | "Quiet" | "Grateful" | "Tired";

export interface DailyQuestionItem {
  id: string;
  dateLabel: string;
  category: PromptCategory;
  prompt: string;
  saeeAnswer: string | null;
  saeeAnsweredAt: string | null;
  manthanAnswer: string | null;
  manthanAnsweredAt: string | null;
  skipped?: boolean;
}

export interface ClipCommentItem {
  id: string;
  author: "Manthan" | "Saee";
  text: string;
  timeLabel: string;
}

export interface MemoryItem {
  id: string;
  title: string;
  caption: string;
  dateLabel: string;
  placeLabel?: string;
  tags?: string[];
  collection: string;
  isFavourite: boolean;
  isClip: boolean;
  durationLabel?: string;
  imageKey: MemoryImageKey;
  localPhotoUri?: string;
  localVideoUri?: string;
  localPosterUri?: string;
  addedBy: "Manthan" | "Saee";
  onThisDay?: boolean;
  reaction?: WarmReaction | null;
  quickNote?: string;
  clipComments?: ClipCommentItem[];
  sourceLink?: {
    platform: string;
    url: string;
    note: string;
  };
}

export interface UploadQueueItem {
  id: string;
  title: string;
  kind: "Photo" | "Clip" | "Voice note";
  progress: number;
  status: "uploading" | "queued" | "paused" | "completed";
}

export type LetterKind = "letter" | "secret_drop" | "time_capsule";
export type LetterStatus = "ready" | "sealed" | "opened" | "draft";

export interface LetterItem {
  id: string;
  title: string;
  kind: LetterKind;
  from: "Manthan" | "Saee";
  to: "Manthan" | "Saee";
  status: LetterStatus;
  unlockLabel: string;
  unlockDateLabel?: string;
  timezoneLabel?: string;
  /** Strictly withheld from UI, previews, and search when status === "sealed". */
  body: string;
  openedAt?: string;
}

export type PlanStage = "idea" | "planned" | "done";

export interface PlanItem {
  id: string;
  title: string;
  stage: PlanStage;
  dateLabel: string;
  timeLabel?: string;
  placeLabel?: string;
  note: string;
  addedToCalendar: boolean;
}

export interface ImportantDateItem {
  id: string;
  title: string;
  countdownLabel: string;
  dateLabel: string;
  enabled: boolean;
}

export interface MusicCardItem {
  id: string;
  title: string;
  artist: string;
  album?: string;
  note: string;
  platform: "Spotify" | "Apple Music" | "YouTube Music";
  url: string;
  addedBy: "Manthan" | "Saee";
  listName: string;
}

export interface GratitudeItem {
  id: string;
  text: string;
  from: "Manthan" | "Saee";
  dateLabel: string;
}

export interface BucketItem {
  id: string;
  title: string;
  horizon: "Someday" | "This year" | "Our future";
  note: string;
  addedBy: "Manthan" | "Saee";
  graduatedToPlanId?: string;
}

export type FutureCategory =
  | "Travel"
  | "Home"
  | "Career"
  | "Health"
  | "Learning"
  | "Savings"
  | "Relationship";

export type FutureHorizon = "This year" | "Someday" | "5 years" | "10 years";

export type GoalStatus = "active" | "resting" | "completed";

export interface GoalStepItem {
  id: string;
  title: string;
  owner: "Manthan" | "Saee" | "Us";
  optionalDate?: string;
  done: boolean;
}

export interface GoalEncouragementItem {
  id: string;
  author: "Manthan" | "Saee";
  text: string;
  timeLabel: string;
}

export interface FutureGoalItem {
  id: string;
  title: string;
  category: FutureCategory;
  horizon: FutureHorizon;
  kind: "shared" | "personal";
  owner: "Manthan" | "Saee" | "Us";
  supportVisibility: "shared" | "private";
  targetDate?: string;
  savingsTargetManual?: number;
  savingsSavedManual?: number;
  status: GoalStatus;
  note: string;
  steps: GoalStepItem[];
  encouragements: GoalEncouragementItem[];
  savedToMemory?: boolean;
  graduatedPlanId?: string;
}

export interface VisionBoardItem {
  id: string;
  title: string;
  note: string;
  imageKey?: MemoryImageKey;
  linkUrl?: string;
  addedBy: "Manthan" | "Saee";
}

export type ChatMessageType = "text" | "photo" | "video" | "file" | "voice" | "rich_card" | "call_event";
export type DeliveryState = "queued" | "sending" | "sent" | "delivered" | "seen";

export interface ChatRichCard {
  kind: "memory" | "clip" | "plan" | "letter" | "song";
  title: string;
  subtitle: string;
  route: string;
  imageKey?: MemoryImageKey;
}

export interface ChatMessageItem {
  id: string;
  clientId: string;
  author: string;
  type: ChatMessageType;
  body: string;
  dateGroup: string;
  timeLabel: string;
  deliveryState: DeliveryState;
  replyToId?: string;
  reaction?: ChatReaction | null;
  pinned?: boolean;
  edited?: boolean;
  deletedForMe?: boolean;
  deletedForBoth?: boolean;
  imageKey?: MemoryImageKey;
  fileName?: string;
  fileSize?: string;
  voiceDurationSec?: number;
  richCard?: ChatRichCard;
}

export interface CallHistoryItem {
  id: string;
  caller: "Manthan" | "Saee";
  kind: "audio" | "video";
  outcome: "connected" | "missed" | "declined";
  durationLabel?: string;
  timeLabel: string;
}

export interface GentleNotificationItem {
  id: string;
  title: string;
  body: string;
  timeLabel: string;
  route: string;
  isNew: boolean;
}

export interface DeviceSession {
  id: string;
  deviceName: string;
  platform: "iPhone" | "Android";
  lastActive: string;
  isCurrent: boolean;
}

export const SAMPLE_TODAY_QUESTION: DailyQuestionItem = {
  id: "q-today",
  dateLabel: "Today · 29 Dec",
  category: "thoughtful",
  prompt: "What small ordinary moment from this week felt unexpectedly warm?",
  saeeAnswer:
    "When you sent that voice note before your morning chai and told me not to rush the day. I replayed it twice on the commute.",
  saeeAnsweredAt: "6:40 pm",
  manthanAnswer: null,
  manthanAnsweredAt: null,
};

export const SAMPLE_PAST_DAYS: DailyQuestionItem[] = [
  {
    id: "q-yesterday",
    dateLabel: "Yesterday · 28 Dec",
    category: "memory",
    prompt: "Which quiet evening together would you happily replay without changing a thing?",
    saeeAnswer: "Sitting by the window after the rain stopped, sharing one pair of earphones.",
    saeeAnsweredAt: "9:15 pm",
    manthanAnswer: "Walking back slowly with warm cutting chai when neither of us wanted the walk to end.",
    manthanAnsweredAt: "9:22 pm",
  },
  {
    id: "q-27",
    dateLabel: "27 Dec",
    category: "appreciation",
    prompt: "Something gentle the other person does that they probably think goes unnoticed.",
    saeeAnswer: null,
    saeeAnsweredAt: null,
    manthanAnswer: null,
    manthanAnsweredAt: null,
    skipped: true,
  },
  {
    id: "q-26",
    dateLabel: "26 Dec",
    category: "future",
    prompt: "A slow Sunday morning we haven't had yet — what is on the table?",
    saeeAnswer: "Filter coffee, two books, a sunlit balcony, and nowhere to be before noon.",
    saeeAnsweredAt: "8:05 pm",
    manthanAnswer: "Fresh toast, quiet music, and planning our next hills trip without opening a map too early.",
    manthanAnsweredAt: "8:18 pm",
  },
];

export const SAMPLE_CHAT_MESSAGES: ChatMessageItem[] = [
  {
    id: "msg-1",
    clientId: "c-1",
    author: "Saee",
    type: "text",
    body: "Reached home safely. Still thinking about how golden the sky looked on the way back.",
    dateGroup: "Yesterday",
    timeLabel: "8:42 pm",
    deliveryState: "seen",
    reaction: "Warmth",
  },
  {
    id: "msg-2",
    clientId: "c-2",
    author: "Manthan",
    type: "voice",
    body: "Quick voice note before dinner — nothing urgent, just wanted to say goodnight early.",
    dateGroup: "Yesterday",
    timeLabel: "9:04 pm",
    deliveryState: "seen",
    voiceDurationSec: 18,
  },
  {
    id: "msg-3",
    clientId: "c-3",
    author: "Saee",
    type: "rich_card",
    body: "Saved this for our next Friday walk.",
    dateGroup: "Today",
    timeLabel: "11:15 am",
    deliveryState: "seen",
    pinned: true,
    richCard: {
      kind: "song",
      title: "Iktara",
      subtitle: "Kavita Seth · Rain & chai",
      route: "/us/music",
    },
  },
  {
    id: "msg-4",
    clientId: "c-4",
    author: "Manthan",
    type: "photo",
    body: "Morning desk light before meetings.",
    dateGroup: "Today",
    timeLabel: "1:20 pm",
    deliveryState: "seen",
    imageKey: "manthan",
  },
  {
    id: "msg-5",
    clientId: "c-5",
    author: "Saee",
    type: "text",
    body: "I answered today's question whenever you're free tonight — no rush at all.",
    dateGroup: "Today",
    timeLabel: "6:41 pm",
    deliveryState: "seen",
    replyToId: "msg-4",
  },
];

export const SAMPLE_CALL_HISTORY: CallHistoryItem[] = [
  {
    id: "call-1",
    caller: "Saee",
    kind: "audio",
    outcome: "connected",
    durationLabel: "14m 22s",
    timeLabel: "Yesterday · 10:15 pm",
  },
  {
    id: "call-2",
    caller: "Manthan",
    kind: "video",
    outcome: "missed",
    timeLabel: "27 Dec · 6:30 pm",
  },
];

export const SAMPLE_MEMORIES: MemoryItem[] = [
  {
    id: "mem-1",
    title: "Evening light on the terrace",
    caption: "We stayed twenty extra minutes just watching the sky turn plum and gold.",
    dateLabel: "29 Dec · One year ago today",
    placeLabel: "Pune terrace",
    tags: ["sunset", "terrace"],
    collection: "Monsoon & golden hours",
    isFavourite: true,
    isClip: false,
    imageKey: "memory",
    addedBy: "Manthan",
    onThisDay: true,
    reaction: "Warmth",
    quickNote: "Still my favourite sky.",
  },
  {
    id: "mem-2",
    title: "Morning window & chai",
    caption: "Before the rest of the world woke up.",
    dateLabel: "22 Dec",
    placeLabel: "Kitchen window",
    tags: ["morning", "chai"],
    collection: "Ordinary Tuesdays",
    isFavourite: true,
    isClip: false,
    imageKey: "saee",
    addedBy: "Saee",
  },
  {
    id: "mem-3",
    title: "Twelve seconds of rain on the cab window",
    caption: "Short clip · quiet rain on the glass as the streetlights blurred.",
    dateLabel: "18 Dec",
    placeLabel: "Marine Drive",
    tags: ["rain", "drive"],
    collection: "Little trips",
    isFavourite: false,
    isClip: true,
    durationLabel: "0:12",
    imageKey: "manthan",
    addedBy: "Manthan",
    reaction: "Held close",
    clipComments: [
      { id: "cc-1", author: "Saee", text: "The sound of the rain in this one is everything.", timeLabel: "18 Dec" },
    ],
  },
  {
    id: "mem-4",
    title: "Warm evening walk back home",
    caption: "Slow footsteps, street lamps turning on one by one.",
    dateLabel: "14 Dec",
    placeLabel: "Hill road",
    tags: ["evening", "walk"],
    collection: "Little trips",
    isFavourite: true,
    isClip: true,
    durationLabel: "0:18",
    imageKey: "memory",
    addedBy: "Saee",
    clipComments: [],
  },
  {
    id: "mem-5",
    title: "Late bookshop detour",
    caption: "Found two postcards we promised to mail to ourselves next year.",
    dateLabel: "11 Dec",
    placeLabel: "Old bookshop",
    tags: ["books", "postcards"],
    collection: "Ordinary Tuesdays",
    isFavourite: false,
    isClip: false,
    imageKey: "memory",
    addedBy: "Saee",
  },
];

export const SAMPLE_UPLOAD_QUEUE: UploadQueueItem[] = [
  {
    id: "up-1",
    title: "Evening walk clip (14s)",
    kind: "Clip",
    progress: 1,
    status: "completed",
  },
];

export const SAMPLE_LETTERS: LetterItem[] = [
  {
    id: "let-welcome",
    title: "Welcome home, Saee",
    kind: "letter",
    from: "Manthan",
    to: "Saee",
    status: "ready",
    unlockLabel: "Ready for you now",
    body:
      "I wanted to build a small quiet room where it is only ever the two of us. No noise, no feed, no rushing. Just a place to leave small moments, ask one gentle question a day, and keep what matters safe.",
  },
  {
    id: "let-drop-1",
    title: "For a heavy evening",
    kind: "secret_drop",
    from: "Manthan",
    to: "Saee",
    status: "ready",
    unlockLabel: "Secret drop · Ready to open",
    body:
      "If today asked too much of you, put your phone down after reading this, drink some water, and remember you do not have to carry everything at once. I am right here whenever you want to talk — or sit quietly.",
  },
  {
    id: "let-capsule-1",
    title: "Sealed for our anniversary",
    kind: "time_capsule",
    from: "Manthan",
    to: "Saee",
    status: "sealed",
    unlockLabel: "Opens on 12 Aug",
    unlockDateLabel: "12 Aug 2027 · 8:00 am",
    timezoneLabel: "Asia/Kolkata (IST)",
    body:
      "This content is never displayed, previewed, or indexed in search until the server unlock timestamp is reached.",
  },
  {
    id: "let-capsule-2",
    title: "What I noticed in December",
    kind: "letter",
    from: "Saee",
    to: "Manthan",
    status: "opened",
    unlockLabel: "Opened 24 Dec",
    openedAt: "24 Dec",
    body:
      "Thank you for always making ordinary evenings feel unhurried. Even a ten-minute call with you resets my whole day.",
  },
  {
    id: "let-draft-1",
    title: "Note for your birthday morning",
    kind: "time_capsule",
    from: "Manthan",
    to: "Saee",
    status: "draft",
    unlockLabel: "Draft · Private to author",
    body: "Started writing about the first time we laughed over burnt toast...",
  },
];

export const SAMPLE_PLANS: PlanItem[] = [
  {
    id: "plan-1",
    title: "Chai & slow sunset walk",
    stage: "planned",
    dateLabel: "This Friday · 2 Jan",
    timeLabel: "5:45 pm",
    placeLabel: "Hill road promenade",
    note: "No phones out except for one Little Window photo.",
    addedToCalendar: true,
  },
  {
    id: "plan-2",
    title: "Cook pasta from scratch together",
    stage: "idea",
    dateLabel: "Next quiet Sunday · 4 Jan",
    placeLabel: "Home kitchen",
    note: "Put our shared playlist on while the sauce simmers.",
    addedToCalendar: false,
  },
  {
    id: "plan-3",
    title: "Visit the old botanical garden",
    stage: "done",
    dateLabel: "14 Dec",
    placeLabel: "Botanical garden",
    note: "Saved three photos to Little trips.",
    addedToCalendar: true,
  },
];

function nextAnnualCountdownLabel(month: number, day: number): string {
  const now = new Date();
  const todayUtc = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  let targetUtc = Date.UTC(now.getFullYear(), month - 1, day);
  if (targetUtc < todayUtc) {
    targetUtc = Date.UTC(now.getFullYear() + 1, month - 1, day);
  }
  const diffDays = Math.round((targetUtc - todayUtc) / 86_400_000);
  if (diffDays === 0) return "Today";
  return `in ${diffDays} ${diffDays === 1 ? "day" : "days"}`;
}

export const SAMPLE_IMPORTANT_DATES: ImportantDateItem[] = [
  {
    id: "date-1",
    title: "Our anniversary",
    countdownLabel: nextAnnualCountdownLabel(8, 12),
    dateLabel: "12 Aug",
    enabled: true,
  },
  {
    id: "date-2",
    title: "Saee's birthday",
    countdownLabel: nextAnnualCountdownLabel(6, 12),
    dateLabel: "12 Jun",
    enabled: true,
  },
  {
    id: "date-3",
    title: "Manthan's birthday",
    countdownLabel: nextAnnualCountdownLabel(10, 22),
    dateLabel: "22 Oct",
    enabled: true,
  },
];

export const SAMPLE_MUSIC_CARDS: MusicCardItem[] = [
  {
    id: "song-1",
    title: "Kun Faya Kun (Acoustic evening cut)",
    artist: "A. R. Rahman",
    album: "Rockstar",
    note: "For late drives when nobody speaks for ten minutes.",
    platform: "Spotify",
    url: "https://open.spotify.com",
    addedBy: "Manthan",
    listName: "Late evening drives",
  },
  {
    id: "song-2",
    title: "Iktara",
    artist: "Kavita Seth, Amitabh Bhattacharya",
    album: "Wake Up Sid",
    note: "Always reminds me of monsoon mornings.",
    platform: "Apple Music",
    url: "https://music.apple.com",
    addedBy: "Saee",
    listName: "Rain & chai",
  },
];

export const SAMPLE_GRATITUDE: GratitudeItem[] = [
  {
    id: "grat-1",
    text: "Thank you for remembering how I take my chai without me asking twice.",
    from: "Saee",
    dateLabel: "27 Dec",
  },
  {
    id: "grat-2",
    text: "For sending a photo of the sunset when I was stuck indoors all day.",
    from: "Manthan",
    dateLabel: "23 Dec",
  },
  {
    id: "grat-3",
    text: "For listening calmly when I needed to think out loud instead of fixing it right away.",
    from: "Saee",
    dateLabel: "19 Dec",
  },
];

export const SAMPLE_BUCKET_LIST: BucketItem[] = [
  {
    id: "buck-1",
    title: "Watch the first monsoon fog in Mahabaleshwar",
    horizon: "This year",
    note: "Thermos of masala chai and zero itinerary.",
    addedBy: "Manthan",
  },
  {
    id: "buck-2",
    title: "Write letters to open on our fifth year",
    horizon: "Our future",
    note: "Seal them in Letters once we pick the date together.",
    addedBy: "Saee",
  },
  {
    id: "buck-3",
    title: "Take a pottery class on a Saturday morning",
    horizon: "Someday",
    note: "Even if both bowls turn out lopsided.",
    addedBy: "Saee",
  },
];

export const SAMPLE_FUTURE_GOALS: FutureGoalItem[] = [
  {
    id: "goal-1",
    title: "A quiet monsoon week in the hills",
    category: "Travel",
    horizon: "This year",
    kind: "shared",
    owner: "Us",
    supportVisibility: "shared",
    targetDate: "July 2027",
    savingsTargetManual: 45000,
    savingsSavedManual: 18500,
    status: "active",
    note: "Slow mornings, mist on the balcony, and no rushed sightseeing.",
    steps: [
      { id: "gs-1", title: "Pick three quiet homestays to shortlist", owner: "Saee", done: true },
      { id: "gs-2", title: "Set aside our manual travel fund calmly", owner: "Us", done: false },
      { id: "gs-3", title: "Block one unhurried week off work", owner: "Manthan", optionalDate: "May 2027", done: false },
    ],
    encouragements: [
      { id: "ge-1", author: "Saee", text: "Already picturing morning chai on a misty porch.", timeLabel: "2 days ago" },
    ],
  },
  {
    id: "goal-2",
    title: "Build a Sunday reading corner at home",
    category: "Home",
    horizon: "Someday",
    kind: "shared",
    owner: "Us",
    supportVisibility: "shared",
    status: "active",
    note: "Warm lamp, two shelves of books we loved, and soft floor cushions.",
    steps: [
      { id: "gs-4", title: "Save inspiration cards to our Dream Board", owner: "Us", done: true },
      { id: "gs-5", title: "Pick out a warm brass floor lamp together", owner: "Saee", done: false },
    ],
    encouragements: [],
  },
  {
    id: "goal-3",
    title: "Finish Saee's design portfolio refresh",
    category: "Career",
    horizon: "This year",
    kind: "personal",
    owner: "Saee",
    supportVisibility: "shared",
    status: "active",
    note: "One case study a month — calm pace, zero pressure.",
    steps: [
      { id: "gs-6", title: "Select two favourite projects", owner: "Saee", done: true },
      { id: "gs-7", title: "Review copy over chai together", owner: "Manthan", done: false },
    ],
    encouragements: [
      { id: "ge-2", author: "Manthan", text: "Your eye for warmth is unmatched — here whenever you want a second pair of eyes.", timeLabel: "Yesterday" },
    ],
  },
  {
    id: "goal-4",
    title: "Five-year anniversary letter tradition",
    category: "Relationship",
    horizon: "5 years",
    kind: "shared",
    owner: "Us",
    supportVisibility: "shared",
    status: "resting",
    note: "Resting gently until our 12 August anniversary ritual.",
    steps: [
      { id: "gs-8", title: "Seal our Year 1 capsules together", owner: "Us", done: false },
    ],
    encouragements: [],
  },
];

export const SAMPLE_VISION_BOARD: VisionBoardItem[] = [
  {
    id: "vb-1",
    title: "Sunlit reading corner",
    note: "Warm ivory walls, low wooden shelf, soft lamp light.",
    imageKey: "manthan",
    addedBy: "Saee",
  },
  {
    id: "vb-2",
    title: "Evening terrace & string lights",
    note: "Where we talk after long weeks.",
    imageKey: "memory",
    addedBy: "Manthan",
  },
  {
    id: "vb-3",
    title: "Slow morning coffee ritual",
    note: "Two ceramic mugs before checking the world.",
    imageKey: "saee",
    addedBy: "Saee",
  },
  {
    id: "vb-4",
    title: "Autumn maples in Kyoto",
    note: "Wooden tea houses, quiet paths & rain on roofs.",
    imageKey: "memory",
    addedBy: "Manthan",
  },
];

export const SAMPLE_NOTIFICATIONS: GentleNotificationItem[] = [
  {
    id: "not-1",
    title: "Daily question",
    body: "Saee answered today's question. Yours unlocks both.",
    timeLabel: "6:40 pm",
    route: "/(tabs)/days",
    isNew: true,
  },
  {
    id: "not-2",
    title: "Chat",
    body: "Something new in Us.",
    timeLabel: "6:41 pm",
    route: "/(tabs)/chat",
    isNew: true,
  },
  {
    id: "not-3",
    title: "On this day",
    body: "A memory from one year ago is resting on Home.",
    timeLabel: "9:00 am",
    route: "/(tabs)/memories",
    isNew: false,
  },
];

export const SAMPLE_DEVICES: DeviceSession[] = [
  {
    id: "dev-1",
    deviceName: "Manthan's iPhone",
    platform: "iPhone",
    lastActive: "Active now · this device",
    isCurrent: true,
  },
  {
    id: "dev-2",
    deviceName: "Saee's Phone",
    platform: "Android",
    lastActive: "Active 18 minutes ago",
    isCurrent: false,
  },
];
