export function getOpenApiSpec() {
  return {
    openapi: '3.1.0',
    info: {
      title: 'MyDay API',
      version: '1.0.0',
      description:
        'Internal & automation APIs for MyDay (Vietcombank notifications, Invoices, Affiliate links, Telegram bot, and Cron).',
    },
    servers: [
      { url: 'https://www.myday.io.vn', description: 'Production (canonical www)' },
      { url: 'http://localhost:3000', description: 'Local Development' },
    ],
    tags: [
      { name: 'Invoices', description: 'Generate & retrieve PDF invoices' },
      { name: 'Bank', description: 'Vietcombank notification ingestion' },
      { name: 'Affiliate', description: 'Shopee & Lazada affiliate conversion' },
      { name: 'Automation', description: 'Telegram webhook & scheduled reminders' },
    ],
    components: {
      securitySchemes: {
        BearerAuth: {
          type: 'http',
          scheme: 'bearer',
          description:
            'Server-side secret (BANK_NOTIFICATION_SECRET / INVOICE_API_SECRET / AFFILIATE_API_SECRET / CRON_SECRET).',
        },
      },
    },
    paths: {
      '/api/invoices': {
        get: {
          tags: ['Invoices'],
          summary: 'List invoices',
          security: [{ BearerAuth: [] }],
          parameters: [
            {
              name: 'limit',
              in: 'query',
              schema: { type: 'integer', default: 20, minimum: 1, maximum: 100 },
            },
            {
              name: 'is_paid',
              in: 'query',
              schema: { type: 'string', enum: ['true', 'false'] },
            },
            {
              name: 'invoice_number',
              in: 'query',
              schema: { type: 'integer', minimum: 1 },
            },
          ],
          responses: {
            '200': { description: 'List of invoices (JSON)' },
            '401': { description: 'Unauthorized' },
          },
        },
      },
      '/api/invoices/{id}/pdf': {
        get: {
          tags: ['Invoices'],
          summary: 'Download invoice PDF by UUID or invoice_number',
          security: [{ BearerAuth: [] }],
          parameters: [
            {
              name: 'id',
              in: 'path',
              required: true,
              description: 'Invoice UUID or numeric invoice_number (e.g. 42)',
              schema: { type: 'string' },
            },
          ],
          responses: {
            '200': {
              description: 'Rendered PDF file',
              content: { 'application/pdf': { schema: { type: 'string', format: 'binary' } } },
            },
            '404': { description: 'Invoice not found' },
          },
        },
      },
      '/api/invoice/from-excel': {
        post: {
          tags: ['Invoices'],
          summary: 'Generate PDF invoice from Excel (.xlsx) worklog',
          security: [{ BearerAuth: [] }],
          requestBody: {
            required: true,
            content: {
              'multipart/form-data': {
                schema: {
                  type: 'object',
                  required: ['file'],
                  properties: {
                    file: { type: 'string', format: 'binary' },
                    invoice_number: { type: 'integer', minimum: 1 },
                    date: { type: 'string', example: '2026-12-15' },
                    save: { type: 'string', enum: ['true', 'false'], default: 'true' },
                    hourly_rate: { type: 'number' },
                    max_hours: { type: 'number' },
                    tax_rate: { type: 'number' },
                    sender_name: { type: 'string' },
                    bill_to: { type: 'string' },
                  },
                },
              },
            },
          },
          responses: {
            '200': {
              description: 'Generated PDF binary',
              content: { 'application/pdf': { schema: { type: 'string', format: 'binary' } } },
            },
            '400': { description: 'Missing/invalid file or parameters' },
            '401': { description: 'Unauthorized' },
          },
        },
      },
      '/api/bank-notification': {
        post: {
          tags: ['Bank'],
          summary: 'Ingest Vietcombank notification from iPhone Shortcut',
          security: [{ BearerAuth: [] }],
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['app', 'notification'],
                  properties: {
                    app: { type: 'string', example: 'VCB Digibank' },
                    notification: {
                      type: 'string',
                      example:
                        'Số dư TK VCB xxxxx1234 +50,000 VND lúc 07-10-2024 15:16:25. Ref: FT24281893900554.',
                    },
                    received_at: { type: 'string', example: '2026-12-11T12:30:00+07:00' },
                  },
                },
              },
            },
          },
          responses: {
            '200': { description: 'Processed / duplicate / ignored / failed status' },
            '400': { description: 'Invalid payload or unsupported app' },
            '401': { description: 'Unauthorized' },
          },
        },
      },
      '/api/affiliate/convert': {
        post: {
          tags: ['Affiliate'],
          summary: 'Convert Shopee/Lazada links or text into affiliate links',
          security: [{ BearerAuth: [] }],
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['text'],
                  properties: {
                    text: { type: 'string', example: 'https://s.shopee.vn/abc123' },
                    sub_id: { type: 'string', example: 'threads' },
                  },
                },
              },
            },
          },
          responses: {
            '200': { description: 'Converted affiliate URL and text' },
            '400': { description: 'No supported links found' },
            '401': { description: 'Unauthorized' },
          },
        },
      },
      '/api/telegram/webhook': {
        post: {
          tags: ['Automation'],
          summary: 'Telegram Bot webhook (commands & .xlsx invoice upload)',
          responses: { '200': { description: 'Handled' } },
        },
      },
      '/api/cron/remind': {
        get: {
          tags: ['Automation'],
          summary: 'Scheduled bi-weekly timesheet & upcoming bills reminder',
          security: [{ BearerAuth: [] }],
          responses: { '200': { description: 'Executed' } },
        },
      },
    },
  }
}
