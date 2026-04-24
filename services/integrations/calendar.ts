import * as Calendar from 'expo-calendar';

async function getWritableCalendarId(): Promise<string> {
  const calendars = await Calendar.getCalendarsAsync(Calendar.EntityTypes.EVENT);
  const writable = calendars.find((c) => c.allowsModifications);
  if (!writable) {
    throw new Error('No writable calendar found on this device.');
  }
  return writable.id;
}

export async function createCalendarEvent(params: {
  title: string;
  notes?: string;
  startDate: Date;
  endDate?: Date;
}): Promise<string> {
  const permission = await Calendar.requestCalendarPermissionsAsync();
  if (!permission.granted) {
    throw new Error('Calendar permission is required to schedule.');
  }

  const calendarId = await getWritableCalendarId();
  const endDate = params.endDate ?? new Date(params.startDate.getTime() + 30 * 60 * 1000);
  const eventId = await Calendar.createEventAsync(calendarId, {
    title: params.title,
    notes: params.notes,
    startDate: params.startDate,
    endDate,
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
  });
  return eventId;
}
