const googleOAuthService = require('./googleOAuthService');

const CALENDAR_API_BASE = 'https://www.googleapis.com/calendar/v3/calendars/primary/events';

const calendarService = {
  /**
   * Schedules or drafts a monthly financial review event on Google Calendar.
   *
   * @param {string} userId - Authenticated user's ID
   * @param {Object} options
   * @param {string} [options.reviewDate] - Target date in YYYY-MM-DD or ISO format
   * @param {string} [options.title] - Event title
   * @param {number} [options.durationMinutes=30] - Meeting length
   * @param {string} [options.description] - Agenda and notes
   * @param {boolean} [options.confirmed=false] - Whether the user has explicitly confirmed scheduling
   * @param {Function} [options.customFetch] - Optional fetch override for unit testing
   * @returns {Promise<Object>}
   */
  async scheduleFinancialReview(userId, options = {}) {
    const {
      reviewDate,
      title = 'Monthly Financial Review - FinanceFlow',
      durationMinutes = 30,
      description = 'Review previous month spending, budget limits, savings goals, and cash flow.',
      confirmed = false,
      customFetch,
    } = options;

    // Determine target start and end dates in UTC
    let startDate;
    if (reviewDate) {
      startDate = new Date(reviewDate);
      if (isNaN(startDate.getTime())) {
        startDate = new Date();
        startDate.setDate(startDate.getDate() + 7); // Default: 7 days from now
      }
    } else {
      const now = new Date();
      startDate = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1, 10, 0, 0, 0));
    }

    const endDate = new Date(startDate.getTime() + durationMinutes * 60 * 1000);

    const proposedEvent = {
      title,
      start: startDate.toISOString(),
      end: endDate.toISOString(),
      durationMinutes,
      description,
    };

    // If unconfirmed, return a proposal first (Human-in-the-Loop principle)
    if (!confirmed) {
      return {
        status: 'proposal',
        requiresConfirmation: true,
        proposedEvent,
        message: `Proposed review reminder on ${startDate.toISOString().split('T')[0]} at ${startDate.toISOString().split('T')[1].slice(0, 5)} UTC ("${title}"). Please confirm if you would like me to add this to your Google Calendar.`,
      };
    }

    // Check if user has an active Google OAuth connection
    const accessToken = await googleOAuthService.getValidAccessToken(userId);
    if (!accessToken) {
      return {
        status: 'unconnected',
        requiresConfirmation: false,
        message: 'Google Calendar integration is not connected. To schedule automated reminders on your calendar, please connect your Google account in Settings > Integrations.',
        proposedEvent,
      };
    }

    // Build Google Calendar Event payload
    const eventBody = {
      summary: title,
      description,
      start: {
        dateTime: startDate.toISOString(),
        timeZone: 'UTC',
      },
      end: {
        dateTime: endDate.toISOString(),
        timeZone: 'UTC',
      },
      reminders: {
        useDefault: false,
        overrides: [
          { method: 'popup', minutes: 30 },
          { method: 'email', minutes: 1440 }, // 1 day before
        ],
      },
    };

    const fetchFn = customFetch || fetch;

    try {
      const response = await fetchFn(CALENDAR_API_BASE, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(eventBody),
      });

      const data = await response.json();

      if (!response.ok || data.error) {
        return {
          status: 'error',
          error: data.error?.message || 'Google Calendar API rejected event creation.',
          proposedEvent,
        };
      }

      return {
        status: 'scheduled',
        eventId: data.id,
        htmlLink: data.htmlLink,
        summary: data.summary,
        start: data.start?.dateTime || startDate.toISOString(),
        end: data.end?.dateTime || endDate.toISOString(),
        message: `Successfully scheduled "${title}" on your Google Calendar for ${startDate.toISOString().split('T')[0]}.`,
      };
    } catch (err) {
      return {
        status: 'error',
        error: err.message,
        proposedEvent,
      };
    }
  },
};

module.exports = calendarService;

