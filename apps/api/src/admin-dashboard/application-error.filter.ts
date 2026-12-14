import {
  ArgumentsHost,
  Catch,
  HttpException,
  Inject,
  Logger,
} from "@nestjs/common";
import { BaseExceptionFilter, HttpAdapterHost } from "@nestjs/core";
import type { Request } from "express";
import { createApplicationErrorRequestContext } from "./application-error-request-context";
import {
  ADMIN_DASHBOARD_REPOSITORY,
  type AdminDashboardRepository,
} from "./admin-dashboard.models";

const SAFE_ERROR_CODE_PATTERN = /^[A-Z0-9_]{1,100}$/u;
const SAFE_DIAGNOSTIC_CODE_PATTERN = /^[a-z][a-z0-9_]{0,99}$/u;
const FIRST_PERSISTED_ERROR_STATUS = 500;
const SERVICE_UNAVAILABLE_STATUS = 503;
const UNCLASSIFIED_SERVICE_UNAVAILABLE = "http_503_unclassified";

type RequestWithUser = Request & { user?: { userId?: unknown } };

@Catch()
export class ApplicationErrorFilter extends BaseExceptionFilter {
  private readonly logger = new Logger(ApplicationErrorFilter.name);

  constructor(
    adapterHost: HttpAdapterHost,
    @Inject(ADMIN_DASHBOARD_REPOSITORY)
    private readonly repository: AdminDashboardRepository,
  ) {
    super(adapterHost.httpAdapter);
  }

  override catch(exception: unknown, host: ArgumentsHost): void {
    const statusCode =
      exception instanceof HttpException ? exception.getStatus() : 500;
    if (statusCode >= FIRST_PERSISTED_ERROR_STATUS) {
      const errorCode = readErrorCode(exception, statusCode);
      const diagnosticCode = readDiagnosticCode(exception, statusCode);
      const requestContext =
        statusCode === SERVICE_UNAVAILABLE_STATUS
          ? createApplicationErrorRequestContext(
              host.getArgByIndex<RequestWithUser>(0),
            )
          : undefined;
      void Promise.resolve()
        .then(() =>
          this.repository.recordApplicationError(
            errorCode,
            statusCode,
            diagnosticCode,
            requestContext,
          ),
        )
        .catch(() => {
          this.logger.error("APPLICATION_ERROR_PERSISTENCE_FAILED");
        });
    }
    super.catch(exception, host);
  }
}

function readDiagnosticCode(
  exception: unknown,
  statusCode: number,
): string | undefined {
  if (typeof exception === "object" && exception !== null) {
    if ("applicationErrorDiagnostic" in exception) {
      const diagnosticCode = exception.applicationErrorDiagnostic;
      if (
        typeof diagnosticCode === "string" &&
        SAFE_DIAGNOSTIC_CODE_PATTERN.test(diagnosticCode)
      ) {
        return diagnosticCode;
      }
    }
  }
  return statusCode === SERVICE_UNAVAILABLE_STATUS
    ? UNCLASSIFIED_SERVICE_UNAVAILABLE
    : undefined;
}

function readErrorCode(exception: unknown, statusCode: number): string {
  if (exception instanceof HttpException) {
    const response = exception.getResponse();
    if (
      typeof response === "object" &&
      response !== null &&
      "code" in response &&
      typeof response.code === "string" &&
      SAFE_ERROR_CODE_PATTERN.test(response.code)
    ) {
      return response.code;
    }
  }
  return `HTTP_${statusCode}`;
}
