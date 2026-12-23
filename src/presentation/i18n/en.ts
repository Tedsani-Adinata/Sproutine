import type { IsoWeekday } from "@/shared/date";
import type {
  GrowthStage,
  PlantCondition,
  PlantId,
  PlantRarity,
  PlantSpecies,
  Schedule,
  ThemePreference,
} from "@/domain/types";

export interface StarterTemplate {
  id: string;
  name: string;
  plantId: PlantId;
  schedule: Schedule;
  description: string;
}

export const STARTER_TEMPLATES: readonly StarterTemplate[] = [
  {
    id: "water",
    name: "Drink a glass of water",
    plantId: "sunflower",
    schedule: { type: "daily" },
    description: "Every day · Sunflower",
  },
  {
    id: "read",
    name: "Read for 10 minutes",
    plantId: "daisy",
    schedule: { type: "daily" },
    description: "Every day · Daisy",
  },
  {
    id: "stretch",
    name: "Light stretch or walk",
    plantId: "sunflower",
    schedule: { type: "weekdays", days: [1, 3, 5] },
    description: "Mon, Wed, Fri · Sunflower",
  },
];

export const WEEKDAY_SHORT: Readonly<Record<IsoWeekday, string>> = {
  1: "Mon",
  2: "Tue",
  3: "Wed",
  4: "Thu",
  5: "Fri",
  6: "Sat",
  7: "Sun",
};

export const WEEKDAY_FULL: Readonly<Record<IsoWeekday, string>> = {
  1: "Monday",
  2: "Tuesday",
  3: "Wednesday",
  4: "Thursday",
  5: "Friday",
  6: "Saturday",
  7: "Sunday",
};

export const STAGE_LABELS: Readonly<Record<GrowthStage, string>> = {
  seed: "Seed",
  sprout: "Sprout",
  leafy: "Leafy",
  blooming: "Blooming",
};

export const CONDITION_LABELS: Readonly<Record<PlantCondition, string>> = {
  healthy: "Healthy",
  thirsty: "Thirsty",
  wilted: "Wilted",
};

export const PLANT_NAMES: Readonly<Record<PlantId, string>> = {
  sunflower: "Sunflower",
  daisy: "Daisy",
  lavender: "Lavender",
  cactus: "Cactus",
  rose: "Rose",
  lotus: "Lotus",
  cherry_blossom: "Cherry Blossom",
  bonsai: "Bonsai",
};

export const RARITY_LABELS: Readonly<Record<PlantRarity, string>> = {
  common: "Common",
  rare: "Rare",
  epic: "Epic",
};

export const THEME_LABELS: Readonly<Record<ThemePreference, string>> = {
  system: "System",
  light: "Light",
  dark: "Dark",
};

export const MONTH_SHORT = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

export const messages = {
  app: {
    name: "Sproutine",
    tagline: "Every habit you keep waters your garden.",
  },
  nav: {
    ariaLabel: "Primary navigation",
    home: "Garden",
    habits: "Habits",
    collection: "Collection",
    stats: "Stats",
    settings: "Settings",
  },
  garden: {
    heading: "Your Garden",
    subtitle: "Check off habits below to water each plant.",
    plantNewTitle: "Plant a new habit",
    plantNewHint: "Add a daily or weekday routine to grow a new plot.",
    pointsProgress: (points: number, nextThreshold: number) =>
      `${points} / ${nextThreshold} pts`,
    maxStage: (points: number) => `${points} pts · Fully bloomed`,
    conditionMessage: (plantName: string, condition: PlantCondition): string => {
      if (condition === "thirsty") {
        return `Your ${plantName.toLowerCase()} is thirsty. A little water brings it back.`;
      }
      if (condition === "wilted") {
        return `Your ${plantName.toLowerCase()} wilted while you were away. One check-in revives it.`;
      }
      return `Your ${plantName.toLowerCase()} is thriving.`;
    },
    plantAriaLabel: (plantName: string, stage: GrowthStage, condition: PlantCondition) =>
      `${plantName} plant at ${STAGE_LABELS[stage]} stage, ${CONDITION_LABELS[condition]}`,
  },
  checklist: {
    headingToday: "Today's Checklist",
    headingYesterday: "Yesterday's Backfill",
    dayGroupAriaLabel: "Checklist day",
    viewToday: "Today",
    viewYesterday: "Yesterday",
    backfillHint: "You can check off missed habits from yesterday.",
    emptyScheduledToday: "No habits scheduled for today. Enjoy the rest day!",
    emptyScheduledYesterday: "No habits were scheduled for yesterday.",
    currentStreak: (days: number) => `${days}d streak`,
    longestStreak: (days: number) => `Best ${days}d`,
    markDone: (name: string) => `Mark ${name} as done`,
    markUndone: (name: string) => `Undo completion for ${name}`,
    completedBadge: "Watered",
    toggleErrorFallback: "Could not update habit completion.",
  },
  onboarding: {
    heading: "Start your first garden plot",
    description:
      "Pick a gentle starter habit below or create your own. Plants grow as you check in and never die if you miss a day.",
    createCustom: "Create custom habit",
    adding: "Planting...",
  },
  habits: {
    heading: "Manage Habits",
    subtitle: "Create, edit, or archive habits. Archiving keeps your completion history.",
    addNew: "New Habit",
    editHabit: "Edit Habit",
    archiveHabit: "Archive",
    archiveConfirmTitle: "Archive this habit?",
    archiveConfirmBody: (name: string) =>
      `"${name}" will leave your active garden, while its past completions and unlock progress stay saved.`,
    archiveConfirmAction: "Archive habit",
    emptyTitle: "No active habits yet",
    emptyDescription: "Plant your first habit to start growing your garden.",
    pointsLabel: (points: number) => `${points} pts`,
    form: {
      nameLabel: "Habit name",
      namePlaceholder: "e.g., Drink a glass of water",
      nameHint: "1 to 60 characters",
      scheduleLabel: "Schedule",
      dailyOption: "Every day",
      weekdaysOption: "Specific days",
      weekdaysGroupAriaLabel: "Days of the week",
      plantLabel: "Plant species",
      plantHint: "Unlock more species by building streaks and completing habits.",
      lockedPlantHint: "Locked",
      keptPlantHint: "Current",
      submitCreate: "Plant habit",
      submitUpdate: "Save changes",
      cancel: "Cancel",
      retroactiveNote:
        "Changing a habit's schedule recalculates its streak and growth points using the new schedule.",
      errors: {
        nameRequired: "Habit name is required.",
        nameTooLong: "Habit name must be 60 characters or fewer.",
        weekdaysRequired: "Select at least one day of the week.",
        plantLocked: "Please select an unlocked plant species.",
        saveFailed: "Could not save habit.",
      },
    },
  },
  collection: {
    heading: "Plant Collection",
    subtitle: "Grow habits consistently to unlock new species for your garden.",
    unlockedCount: (unlocked: number, total: number) =>
      `${unlocked} of ${total} species unlocked`,
    statusUnlocked: "Unlocked",
    statusLocked: "Locked",
    starterNote: "Available from day one",
    progressStreak: (current: number, target: number) =>
      `${current} / ${target} day streak`,
    progressCompletions: (current: number, target: number) =>
      `${current} / ${target} check-ins`,
    celebrationTitleSingle: "New plant unlocked!",
    celebrationTitleMultiple: (count: number) => `${count} new plants unlocked!`,
    celebrationSubtitle:
      "Your consistency paid off. You can now plant this species for any new or existing habit.",
    celebrationAction: "Wonderful!",
  },
  stats: {
    heading: "Garden Stats",
    subtitle: "A calm overview of your consistency over time.",
    weeklyRateLabel: "Last 7 days",
    monthlyRateLabel: "Last 30 days",
    totalCheckInsLabel: "Total check-ins",
    longestStreakLabel: "Longest streak",
    bestCurrentStreakLabel: "Best active streak",
    activeStreaksLabel: (activeStreaks: number, activeHabits: number) =>
      `${activeStreaks} of ${activeHabits} active habits on a streak`,
    daysUnit: (days: number) => `${days} ${days === 1 ? "day" : "days"}`,
    completedOfScheduled: (completed: number, scheduled: number) =>
      scheduled === 0 ? "No scheduled days yet" : `${completed} / ${scheduled} scheduled`,
    heatmapHeading: "12-Month Activity",
    heatmapSubtitle: "Every check-in adds shade to your garden calendar.",
    heatmapLegendLess: "Less",
    heatmapLegendMore: "More",
    heatmapCellLabel: (date: string, completedCount: number, scheduledCount: number) => {
      if (completedCount === 0) {
        return `${date}: no check-ins`;
      }
      if (scheduledCount > 0 && completedCount <= scheduledCount) {
        return `${date}: ${completedCount} of ${scheduledCount} scheduled habits completed`;
      }
      return `${date}: ${completedCount} ${completedCount === 1 ? "check-in" : "check-ins"}`;
    },
    heatmapFutureLabel: (date: string) => `${date}: upcoming day`,
  },
  settings: {
    heading: "Settings",
    subtitle: "Manage your account, appearance, timezone, and backups.",
    accountTitle: "Account & Sync",
    accountSubtitleLocal:
      "Sign in or create an account to sync your garden across devices. You can keep using Sproutine locally without an account.",
    accountSubtitleCloud:
      "Your habits and check-ins sync automatically with your account.",
    signInTab: "Sign in",
    registerTab: "Create account",
    emailLabel: "Email",
    emailPlaceholder: "you@example.com",
    passwordLabel: "Password",
    passwordPlaceholder: "At least 8 characters",
    signInButton: "Sign in",
    registerButton: "Create account",
    signOutButton: "Sign out",
    signedInAs: (email: string) => `Signed in as ${email}`,
    signedOutNotice: "Signed out. You are now in local browser mode.",
    signedInNotice: (email: string) => `Signed in as ${email}.`,
    authErrorFallback: "Authentication failed. Please try again.",
    syncStatusSynced: "Synced",
    syncStatusSyncing: "Syncing...",
    syncStatusError: "Sync issue",
    syncRetryButton: "Retry",
    migrationTitle: "Move your local garden to your account?",
    migrationBody: (habitCount: number, completionCount: number) =>
      `You have ${habitCount} ${habitCount === 1 ? "habit" : "habits"} and ${completionCount} ${completionCount === 1 ? "check-in" : "check-ins"} saved in this browser. Import them into your account without duplicates?`,
    migrationConfirm: "Import local data",
    migrationSkip: "Keep separate",
    migrationSuccess: (habitCount: number, completionCount: number) =>
      `Imported ${habitCount} ${habitCount === 1 ? "habit" : "habits"} and ${completionCount} ${completionCount === 1 ? "check-in" : "check-ins"} to your account.`,
    themeTitle: "Appearance",
    themeDescription:
      "Match your system theme automatically or choose light or dark mode.",
    themeGroupAriaLabel: "Theme preference",
    themeSaved: (theme: ThemePreference) => `Theme set to ${THEME_LABELS[theme]}.`,
    themeErrorFallback: "Could not save theme preference.",
    timezoneTitle: "Local Timezone",
    timezoneDescription:
      "Days reset at 00:00 in this timezone. Changing it keeps previously saved completion dates as-is.",
    timezoneLabel: "IANA Timezone",
    timezoneSave: "Save timezone",
    timezoneSaved: "Timezone updated.",
    timezoneInvalid: "Please choose a valid IANA timezone.",
    timezoneErrorFallback: "Could not save timezone.",
    backupTitle: "Export & Import Data",
    backupDescription:
      "Download a JSON backup of your garden or restore from a previous export.",
    exportButton: "Export JSON",
    exportErrorFallback: "Could not export backup.",
    importButton: "Import JSON",
    importConfirmTitle: "Replace current garden data?",
    importConfirmBody:
      "Importing this JSON file will replace your current habits, completions, and settings. This cannot be undone.",
    importConfirmAction: "Replace data",
    importConfirmTitleCloud: "Import data into your account?",
    importConfirmBodyCloud:
      "Importing this JSON file will merge habits and completions into your account without creating duplicates.",
    importConfirmActionCloud: "Import data",
    importSuccess: "Garden data imported successfully.",
    importInvalidFallback: "Selected file is not a valid Sproutine JSON backup.",
    importErrorFallback: "Could not import data.",
    resetTitle: "Reset Local Data",
    resetDescription:
      "Clear all habits, completions, and settings in this browser to start fresh.",
    resetButton: "Reset all data",
    resetConfirmTitle: "Reset all Sproutine data?",
    resetConfirmBody:
      "All habits and completion history in this browser will be permanently cleared. Export a JSON backup first if you want to keep a copy.",
    resetConfirmAction: "Yes, reset data",
    resetSuccess: "All local data has been reset.",
    resetErrorFallback: "Could not reset data.",
  },
  reminders: {
    title: "Daily Reminders",
    description:
      "Get a gentle browser notification when you still have unwatered habits scheduled for today.",
    enableLabel: "Enable daily reminder",
    timeLabel: "Reminder time (your configured timezone)",
    saveButton: "Save reminder",
    savedNotice: "Reminder preference saved.",
    permissionBlockedAlert:
      "Browser notifications are blocked or not allowed. Allow notifications in your browser's site settings to enable reminders.",
    invalidTime: "Please select a valid time (HH:MM).",
    requestPermissionButton: "Allow notifications",
    testButton: "Send test notification",
    testSentNotice: "Test notification sent.",
    testFailedNotice: "Could not display notification. Check your browser permissions.",
    permissionGranted: "Notifications allowed",
    permissionDefault: "Permission not yet requested",
    permissionDenied: "Notifications blocked in browser",
    permissionUnsupported: "Notifications are not supported in this browser",
    notificationTitle: "Sproutine — Time to water your garden",
    notificationBody: (pendingCount: number) =>
      pendingCount === 1
        ? "You have 1 habit scheduled today waiting to be watered."
        : `You have ${pendingCount} habits scheduled today waiting to be watered.`,
    testNotificationTitle: "Sproutine test reminder",
    testNotificationBody: "Notifications are working on this device.",
    platformCaveatsTitle: "Platform notes (best effort)",
    platformCaveats: [
      "Reminders run locally in your browser and fire only while Sproutine is open in a tab or installed PWA window (no background push server).",
      "On iOS Safari, web notifications require installing Sproutine to your Home Screen first (iOS 16.4+).",
      "If notifications are blocked, re-enable them in your browser's site settings for this page.",
    ],
  },
  pwa: {
    title: "Install App & Offline Mode",
    description:
      "Install Sproutine on your home screen or desktop. Local mode works offline using your browser storage and cached app shell.",
    installButton: "Install Sproutine",
    installedBadge: "Installed as app",
    installHint:
      "Use your browser menu (Add to Home Screen or Install App) to install Sproutine anytime.",
    installAcceptedNotice: "Sproutine installation started.",
  },
  share: {
    title: "Share Garden",
    description:
      "Export a PNG garden card anytime or publish an optional read-only link to share your garden.",
    exportCardButton: "Download Garden Card (PNG)",
    exportingCardButton: "Generating card...",
    exportCardSuccess: "Garden card downloaded.",
    exportCardError: "Could not generate garden card image.",
    publicLinkTitle: "Public Garden Link (opt-in)",
    publicLinkLocalHint:
      "Sign in to an account above to publish an optional read-only public garden link. PNG garden card export works right away in local mode.",
    publicToggleLabel: "Make my garden publicly visible",
    slugLabel: "Public URL slug",
    slugHint: "3–32 lowercase letters, numbers, or single hyphens.",
    slugPlaceholder: "my-sunny-garden",
    savePublicButton: "Save sharing settings",
    savingPublicButton: "Saving...",
    savedPublicNotice: "Public garden settings saved.",
    savePublicErrorFallback: "Could not save public garden settings.",
    copyLinkButton: "Copy link",
    copiedLinkNotice: "Public garden link copied to clipboard.",
    copyLinkFallbackNotice: "Copy failed — you can copy the link manually.",
    openLinkLabel: "Open public page",
    privacyNote:
      "Only your active habit names, plants, stages, conditions, and streaks appear on your public page. Your email address and archived habits are never shared.",
    cardTitleDefault: "My Sproutine Garden",
    cardTitleSlug: (slug: string) => `@${slug}'s Garden`,
  },
  publicGarden: {
    heading: (slug: string) => `@${slug}'s Garden`,
    subtitle: "A read-only Sproutine virtual garden grown through daily habits.",
    activePlantsLabel: "Active plants",
    totalCheckInsLabel: "Total check-ins",
    bestStreakLabel: "Best streak",
    emptyMessage: "This garden is freshly prepared and waiting for its first seed.",
    ctaLabel: "Grow your own garden",
  },
  recovery: {
    title: "We couldn't read your saved garden data",
    description:
      "Your browser storage appears to contain corrupted or incompatible data. You can download the raw data for inspection or reset to start fresh.",
    downloadRaw: "Download raw data",
    resetAction: "Reset storage",
  },
  common: {
    cancel: "Cancel",
    close: "Close",
    loading: "Loading your garden...",
  },
} as const;

export function formatScheduleSummary(schedule: Schedule): string {
  if (schedule.type === "daily") {
    return "Every day";
  }
  return schedule.days.map((day) => WEEKDAY_SHORT[day]).join(", ");
}

export function formatUnlockHint(plant: Pick<PlantSpecies, "unlockRequirement">): string {
  switch (plant.unlockRequirement.type) {
    case "starter":
      return "Starter";
    case "streak":
      return `${plant.unlockRequirement.days}d streak`;
    case "total_completions":
      return `${plant.unlockRequirement.count} check-ins`;
  }
}

export function formatUnlockRequirementLong(
  plant: Pick<PlantSpecies, "unlockRequirement">,
): string {
  switch (plant.unlockRequirement.type) {
    case "starter":
      return messages.collection.starterNote;
    case "streak":
      return `Reach a ${plant.unlockRequirement.days}-day streak on any habit`;
    case "total_completions":
      return `Complete ${plant.unlockRequirement.count} total check-ins`;
  }
}

export function formatUnlockProgressLabel(
  requirement: PlantSpecies["unlockRequirement"],
  current: number,
  target: number,
): string {
  switch (requirement.type) {
    case "starter":
      return messages.collection.starterNote;
    case "streak":
      return messages.collection.progressStreak(current, target);
    case "total_completions":
      return messages.collection.progressCompletions(current, target);
  }
}
