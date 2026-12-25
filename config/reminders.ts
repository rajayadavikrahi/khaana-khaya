/** Default reminder times (user's time zone). All start switched off until the user turns them on. */
export const reminderDefaults = {
  breakfast: { time: "09:00", label: "Breakfast" },
  lunch: { time: "13:30", label: "Lunch" },
  dinner: { time: "20:30", label: "Dinner" },
  water: { time: "16:00", label: "Water" },
  medicine: { time: "21:00", label: "Medicine" },
  sleep: { time: "22:30", label: "Sleep" },
} as const;

export const reminderOrder = ["breakfast", "lunch", "dinner", "water", "medicine", "sleep"] as const;
export type ReminderKindId = (typeof reminderOrder)[number];

/** "Later" rings again after this many minutes. */
export const laterMinutes = 10;
