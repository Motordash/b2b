// Email types for the service

export interface EmailResponse {
  success: boolean;
  messageId?: string;
  error?: string;
}

export interface Environment {
  POSTMARK_SERVER_TOKEN: string;
  SERVICE_SECRET: string; // Service-to-service authentication
  ENVIRONMENT: string;
  FRONTEND_URL: string;
  ALLOWED_ORIGINS: string;
}
