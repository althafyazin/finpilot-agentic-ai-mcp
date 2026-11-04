const googleOAuthService = require('./googleOAuthService');
const exportService = require('./exportService');

const DRIVE_UPLOAD_URL = 'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart';

const driveService = {
  /**
   * Generates a monthly financial report and uploads it to user's Google Drive.
   *
   * @param {string} userId - Authenticated user's ID
   * @param {Object} options
   * @param {number} [options.month] - Month number (1-12)
   * @param {number} [options.year] - Four-digit year
   * @param {string} [options.fileFormat='csv'] - Export format ('csv')
   * @param {Function} [options.customFetch] - Optional fetch override for unit testing
   * @returns {Promise<Object>}
   */
  async exportReportToDrive(userId, options = {}) {
    const { month, year, fileFormat = 'csv', customFetch } = options;

    const now = new Date();
    const targetMonth = month || now.getUTCMonth() + 1;
    const targetYear = year || now.getUTCFullYear();

    const monthNames = [
      'January', 'February', 'March', 'April', 'May', 'June',
      'July', 'August', 'September', 'October', 'November', 'December',
    ];
    const periodName = `${monthNames[targetMonth - 1]}_${targetYear}`;

    // Check if Google OAuth is connected
    const accessToken = await googleOAuthService.getValidAccessToken(userId);
    if (!accessToken) {
      return {
        status: 'unconnected',
        message: 'Google Drive integration is not connected. To export reports directly to your Google Drive, please connect your Google account in Settings > Integrations.',
        period: `${monthNames[targetMonth - 1]} ${targetYear}`,
      };
    }

    // Generate date range anchored in UTC
    const startDate = new Date(Date.UTC(targetYear, targetMonth - 1, 1, 0, 0, 0, 0));
    const endDate = new Date(Date.UTC(targetYear, targetMonth, 0, 23, 59, 59, 999));

    // Generate CSV data from existing verified exportService
    const csvContent = await exportService.generateFinancialCsv(userId, {
      type: 'all',
      startDate: startDate.toISOString(),
      endDate: endDate.toISOString(),
    });

    const fileName = `FinanceFlow_Report_${periodName}.csv`;
    const mimeType = 'text/csv';

    // Construct multipart/related request body per Google Drive API v3
    const boundary = '-------FinanceFlowDriveBoundary' + Date.now();
    const delimiter = `\r\n--${boundary}\r\n`;
    const closeDelimiter = `\r\n--${boundary}--`;

    const metadata = {
      name: fileName,
      mimeType,
      description: `Automated FinanceFlow monthly financial report for ${monthNames[targetMonth - 1]} ${targetYear}.`,
    };

    const multipartRequestBody =
      delimiter +
      'Content-Type: application/json; charset=UTF-8\r\n\r\n' +
      JSON.stringify(metadata) +
      delimiter +
      `Content-Type: ${mimeType}\r\n\r\n` +
      csvContent +
      closeDelimiter;

    const fetchFn = customFetch || fetch;

    try {
      const response = await fetchFn(DRIVE_UPLOAD_URL, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': `multipart/related; boundary=${boundary}`,
        },
        body: multipartRequestBody,
      });

      const data = await response.json();

      if (!response.ok || data.error) {
        return {
          status: 'error',
          error: data.error?.message || 'Google Drive API rejected file upload.',
          fileName,
        };
      }

      return {
        status: 'uploaded',
        fileId: data.id,
        fileName: data.name || fileName,
        mimeType: data.mimeType || mimeType,
        webViewLink: `https://drive.google.com/file/d/${data.id}/view`,
        sizeBytes: Buffer.byteLength(csvContent, 'utf8'),
        message: `Successfully generated and uploaded "${fileName}" to your Google Drive.`,
      };
    } catch (err) {
      return {
        status: 'error',
        error: err.message,
        fileName,
      };
    }
  },
};

module.exports = driveService;

