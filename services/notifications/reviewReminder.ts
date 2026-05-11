import * as Notifications from 'expo-notifications';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: false,
    shouldSetBadge: false,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

const REVIEW_REMINDER_ID = 'daily-review-reminder';

export async function ensureNotificationPermission(): Promise<boolean> {
  const current = await Notifications.getPermissionsAsync();
  if (current.granted) return true;
  const asked = await Notifications.requestPermissionsAsync();
  return asked.granted;
}

export async function scheduleDailyReviewReminder(hour: number, minute: number): Promise<void> {
  const granted = await ensureNotificationPermission();
  if (!granted) {
    throw new Error('Notifications permission is required.');
  }
  await clearDailyReviewReminder();
  await Notifications.scheduleNotificationAsync({
    identifier: REVIEW_REMINDER_ID,
    content: {
      title: 'Ready to clear your mind for 2 minutes?',
      body: 'Open Review mode and clear a few thoughts.',
      data: { route: '/review' },
    },
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.DAILY,
      hour,
      minute,
    },
  });
}

export async function clearDailyReviewReminder(): Promise<void> {
  const all = await Notifications.getAllScheduledNotificationsAsync();
  const target = all.find((n) => n.identifier === REVIEW_REMINDER_ID);
  if (target) {
    await Notifications.cancelScheduledNotificationAsync(target.identifier);
  }
}
