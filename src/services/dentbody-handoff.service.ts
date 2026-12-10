import { DateTime } from 'luxon';
import { dentbodyBotConfig, DentbodyHandoffWeekday } from '../config/dentbody.config';

function minutesSinceMidnight(value: string): number {
  const [hours, minutes] = value.split(':').map(Number);
  return (hours * 60) + minutes;
}

export class DentbodyHandoffAvailabilityService {
  isAvailable(now: DateTime = DateTime.now()): boolean {
    if (!dentbodyBotConfig.handoff.enabled) return false;
    const localNow = now.setZone(dentbodyBotConfig.handoff.timezone);
    if (localNow.weekday < 1 || localNow.weekday > 5) return false;

    const weekday = localNow.weekday as DentbodyHandoffWeekday;
    const interval = dentbodyBotConfig.handoff.businessHours[weekday];
    const currentMinute = (localNow.hour * 60) + localNow.minute;
    return currentMinute >= minutesSinceMidnight(interval.from)
      && currentMinute < minutesSinceMidnight(interval.to);
  }
}

export const dentbodyHandoffAvailabilityService = new DentbodyHandoffAvailabilityService();
