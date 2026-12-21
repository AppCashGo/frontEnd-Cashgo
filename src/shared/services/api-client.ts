import axios, { type AxiosError, type AxiosRequestConfig } from "axios";
import {
  clearAuthSession,
  getAuthAccessToken,
  getAuthBusinessId,
  getAuthWorkspaceVersion,
  notifyAuthSessionExpired,
} from "@/shared/services/auth-session";
import { notifyApiWriteError } from "@/shared/services/api-write-error-notifications";

export class ApiError extends Error {
  status: number;
  details: unknown;
  kind: ApiErrorKind;
  userMessage: string;
  code?: string;
  fieldErrors?: Record<string, string[]>;
  isNetworkError: boolean;

  constructor(
    message: string,
    status: number,
    details: unknown,
    options: ApiErrorOptions = {},
  ) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.details = details;
    this.kind = options.kind ?? getApiErrorKindFromStatus(status);
    this.userMessage = options.userMessage ?? message;
    this.code = options.code;
    this.fieldErrors = options.fieldErrors;
    this.isNetworkError =
      options.isNetworkError ?? (this.kind === "network" || status === 0);
  }
}

export type ApiErrorKind =
  | "network"
  | "unauthorized"
  | "forbidden"
  | "not_found"
  | "validation"
  | "conflict"
  | "unavailable"
  | "server"
  | "unknown";

type ApiErrorOptions = {
  kind?: ApiErrorKind;
  userMessage?: string;
  code?: string;
  fieldErrors?: Record<string, string[]>;
  isNetworkError?: boolean;
};

export type ApiErrorPayload = {
  message?: string | string[];
  error?: string;
  statusCode?: number;
  code?: string;
  details?: unknown;
  errors?: unknown;
  fieldErrors?: Record<string, string[]>;
};

export type ApiSuccess<TData> =
  | TData
  | {
      data: TData;
      message?: string;
      meta?: Record<string, unknown>;
    };

const DEVELOPMENT_API_URL = "http://localhost:3000/api";
const PRODUCTION_API_URL = "/api";
const LOCAL_API_HOSTS = ["localhost", "127.0.0.1"];
const businessPlanErrorCodes = new Set([
  "BUSINESS_SUSPENDED",
  "BUSINESS_PLAN_EXPIRED",
  "BUSINESS_NO_PLAN",
  "BUSINESS_INVOICE_LIMIT",
  "ALANUBE_MONTHLY_LIMIT",
  "BUSINESS_MODULE_UNAVAILABLE",
  "BUSINESS_USER_LIMIT",
]);

export function getApiBaseUrl() {
  const configuredApiUrl = import.meta.env.VITE_API_URL?.trim();

  if (
    configuredApiUrl &&
    !(import.meta.env.PROD && isLocalApiUrl(configuredApiUrl))
  ) {
    return configuredApiUrl;
  }

  return import.meta.env.DEV ? DEVELOPMENT_API_URL : PRODUCTION_API_URL;
}

function getApiAssetBaseUrl() {
  const apiBaseUrl = getApiBaseUrl();

  return apiBaseUrl.endsWith("/api") ? apiBaseUrl.slice(0, -4) : apiBaseUrl;
}

export function resolveApiAssetUrl(url?: string | null) {
  if (!url) {
    return null;
  }

  if (/^(blob:|data:|https?:\/\/)/i.test(url)) {
    return url;
  }

  return `${getApiAssetBaseUrl()}${url.startsWith("/") ? url : `/${url}`}`;
}

function isLocalApiUrl(url: string) {
  try {
    return LOCAL_API_HOSTS.includes(new URL(url).hostname);
  } catch {
    return false;
  }
}

const apiClient = axios.create({
  baseURL: getApiBaseUrl(),
});

async function parseBlobErrorPayload(payload: unknown) {
  if (!(payload instanceof Blob)) {
    return payload;
  }

  const contentType = payload.type;
  const text = await payload.text();

  if (contentType.includes("application/json")) {
    try {
      return JSON.parse(text) as unknown;
    } catch {
      return text;
    }
  }

  return text;
}

async function toApiError(
  error: unknown,
  handleGlobalAuthFailure = true,
  isCurrentRequest = () => true,
) {
  if (error instanceof ApiError) {
    return error;
  }

  if (!axios.isAxiosError(error)) {
    return normalizeApiError(error);
  }

  const axiosError = error as AxiosError<ApiErrorPayload | Blob | string>;
  const status = axiosError.response?.status ?? 0;
  const payload = await parseBlobErrorPayload(axiosError.response?.data);
  const kind = getApiErrorKindFromStatus(status, !axiosError.response);

  if (status === 401 && handleGlobalAuthFailure && isCurrentRequest()) {
    clearAuthSession();
    notifyAuthSessionExpired();
  }

  const rawMessage =
    extractErrorMessage(payload) ??
    axiosError.response?.statusText ??
    axiosError.message;
  const code = extractErrorCode(payload);
  const userMessage =
    rawMessage && ((status === 401 && !handleGlobalAuthFailure) ||
      (status === 403 && code && businessPlanErrorCodes.has(code)))
      ? rawMessage
      : getApiErrorUserMessage(kind, rawMessage);

  return new ApiError(userMessage, status, payload, {
    code,
    fieldErrors: extractFieldErrors(payload),
    isNetworkError: !axiosError.response,
    kind,
    userMessage,
  });
}

function extractErrorMessage(payload: unknown) {
  if (typeof payload === "string") {
    return payload;
  }

  if (!payload || typeof payload !== "object") {
    return null;
  }

  const message = Reflect.get(payload, "message");

  if (Array.isArray(message)) {
    return message.join(", ");
  }

  if (typeof message === "string") {
    return message;
  }

  return null;
}

function extractErrorCode(payload: unknown) {
  if (!isRecord(payload)) {
    return undefined;
  }

  const code = payload.code;

  return typeof code === "string" ? code : undefined;
}

function extractFieldErrors(payload: unknown) {
  if (!isRecord(payload)) {
    return undefined;
  }

  const directFieldErrors = payload.fieldErrors;

  if (isStringArrayRecord(directFieldErrors)) {
    return directFieldErrors;
  }

  const errors = payload.errors;

  if (isStringArrayRecord(errors)) {
    return errors;
  }

  return undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function isStringArrayRecord(
  value: unknown,
): value is Record<string, string[]> {
  if (!isRecord(value)) {
    return false;
  }

  return Object.values(value).every(
    (entry) =>
      Array.isArray(entry) && entry.every((item) => typeof item === "string"),
  );
}

function getApiErrorKindFromStatus(
  status: number,
  isNetworkError = false,
): ApiErrorKind {
  if (isNetworkError || status === 0) {
    return "network";
  }

  if (status === 401) {
    return "unauthorized";
  }

  if (status === 403) {
    return "forbidden";
  }

  if (status === 404) {
    return "not_found";
  }

  if (status === 409) {
    return "conflict";
  }

  if (status === 422 || status === 400) {
    return "validation";
  }

  if (status === 503) {
    return "unavailable";
  }

  if (status >= 500) {
    return "server";
  }

  return "unknown";
}

function getApiErrorUserMessage(kind: ApiErrorKind, rawMessage?: string | null) {
  const normalizedMessage = translateValidationMessage(rawMessage?.trim());

  if (kind === "validation" && normalizedMessage) {
    return normalizedMessage;
  }

  if (kind === "conflict" && normalizedMessage) {
    return normalizedMessage;
  }

  switch (kind) {
    case "network":
      return "No pudimos conectarnos con el servidor. Revisa tu conexión e intenta nuevamente.";
    case "unauthorized":
      return "Tu sesión expiró. Inicia sesión nuevamente para continuar.";
    case "forbidden":
      return "No tienes permisos para realizar esta acción.";
    case "not_found":
      return "No encontramos la información solicitada.";
    case "validation":
      return "Revisa los datos ingresados e intenta nuevamente.";
    case "conflict":
      return "No pudimos completar la acción porque hay información en conflicto.";
    case "unavailable":
      return "El servicio no está disponible en este momento. Intenta nuevamente en unos minutos.";
    case "server":
      return "Ocurrió un problema en el servidor. Intenta nuevamente en unos minutos.";
    default:
      return normalizedMessage || "No pudimos completar la acción. Intenta nuevamente.";
  }
}

const validationFieldLabels: Record<string, string> = {
  amount: "El valor",
  amountPaid: "El valor pagado",
  balance: "El saldo",
  closingAmount: "El valor de cierre",
  cost: "El costo",
  deliveryFee: "El costo del domicilio",
  discount: "El descuento",
  discountAmount: "El descuento",
  discountOverride: "El descuento",
  discountTotal: "El descuento total",
  manualSubtotal: "El subtotal",
  openingAmount: "El dinero base",
  price: "El precio",
  taxTotal: "El total de impuestos",
  tipAmount: "La propina",
  unitCost: "El costo unitario",
  unitPrice: "El precio unitario",
  unitPriceOverride: "El precio unitario",
}

function translateValidationMessage(message?: string | null) {
  if (!message) {
    return message
  }

  return message.replace(
    /\b([A-Za-z][A-Za-z0-9]*) must be a valid monetary amount\./g,
    (_match, field: string) =>
      `${validationFieldLabels[field] ?? "El valor ingresado"} debe ser un valor monetario válido con máximo dos decimales.`,
  )
}

export function normalizeApiError(
  error: unknown,
  fallbackMessage = "No pudimos completar la acción. Intenta nuevamente.",
) {
  if (error instanceof ApiError) {
    return error;
  }

  if (axios.isAxiosError(error)) {
    const status = error.response?.status ?? 0;
    const kind = getApiErrorKindFromStatus(status, !error.response);
    const rawMessage =
      extractErrorMessage(error.response?.data) ??
      error.response?.statusText ??
      error.message;
    const userMessage = getApiErrorUserMessage(kind, rawMessage);

    if (status === 401) {
      clearAuthSession();
      notifyAuthSessionExpired();
    }

    return new ApiError(userMessage, status, error.response?.data ?? error, {
      code: extractErrorCode(error.response?.data),
      fieldErrors: extractFieldErrors(error.response?.data),
      isNetworkError: !error.response,
      kind,
      userMessage,
    });
  }

  if (error instanceof Error) {
    return new ApiError(error.message || fallbackMessage, 0, error, {
      kind: "unknown",
      userMessage: error.message || fallbackMessage,
    });
  }

  return new ApiError(fallbackMessage, 0, error, {
    kind: "unknown",
    userMessage: fallbackMessage,
  });
}

export function getApiErrorMessage(
  error: unknown,
  fallbackMessage = "No pudimos completar la acción. Intenta nuevamente.",
) {
  return normalizeApiError(error, fallbackMessage).userMessage;
}

export function shouldRetryApiError(
  error: unknown,
  failureCount: number,
  maxRetries = 1,
) {
  if (failureCount >= maxRetries) {
    return false;
  }

  const apiError = normalizeApiError(error);

  return apiError.kind === "network" || apiError.kind === "server";
}

export function unwrapApiSuccess<TData>(payload: ApiSuccess<TData>) {
  if (!isRecord(payload) || !("data" in payload)) {
    return payload as TData;
  }

  const keys = Object.keys(payload);
  const isApiEnvelope = keys.every((key) =>
    ["data", "message", "meta"].includes(key),
  );

  return isApiEnvelope ? (payload.data as TData) : (payload as TData);
}

type JsonRequestOptions = {
  accessToken?: string;
  withCredentials?: boolean;
  signal?: AbortSignal;
  businessId?: string;
  handleGlobalAuthFailure?: boolean;
  onUnauthorized?: () => void;
  suppressNetworkWriteNotification?: boolean;
  suppressWriteErrorNotification?: boolean;
};

type BlobRequestOptions = JsonRequestOptions & {
  accept?: string;
};

function buildHeaders(
  options?: JsonRequestOptions,
  contentType?: "application/json",
) {
  const headers: Record<string, string> = {
    Accept: "application/json",
  };

  if (contentType) {
    headers["Content-Type"] = contentType;
  }

  const accessToken = options?.accessToken ?? getAuthAccessToken();
  const businessId = options?.businessId ?? getAuthBusinessId();

  if (accessToken) {
    headers.Authorization = `Bearer ${accessToken}`;
  }

  if (businessId) {
    headers["X-Business-Id"] = businessId;
  }

  return headers;
}

const pendingBusinessWrites = new Map<string, number>();

export function hasPendingBusinessWrites(businessId: string) {
  return (pendingBusinessWrites.get(businessId) ?? 0) > 0;
}

function getRequestContext(headers: Record<string, string>) {
  const token = getAuthAccessToken();
  const businessId = getAuthBusinessId();
  const workspaceVersion = getAuthWorkspaceVersion();
  const isWorkspaceRequest = Boolean(
    token && businessId && headers.Authorization === `Bearer ${token}` &&
    headers["X-Business-Id"] === businessId,
  );
  const isCurrentSession = () => getAuthWorkspaceVersion() === workspaceVersion;
  const isCurrent = () => isWorkspaceRequest && isCurrentSession();

  return {
    isCurrent,
    isCurrentSession,
    assertCurrentRead() {
      if (isWorkspaceRequest && !isCurrent()) {
        throw new ApiError("El negocio activo cambió.", 0, undefined, {
          code: "BUSINESS_CONTEXT_CHANGED",
          kind: "unknown",
          isNetworkError: false,
        });
      }
    },
    beginWrite() {
      if (!isWorkspaceRequest || !businessId) return () => {};
      pendingBusinessWrites.set(businessId, (pendingBusinessWrites.get(businessId) ?? 0) + 1);
      return () => {
        const remaining = (pendingBusinessWrites.get(businessId) ?? 1) - 1;
        if (remaining > 0) pendingBusinessWrites.set(businessId, remaining);
        else pendingBusinessWrites.delete(businessId);
      };
    },
  };
}

async function requestJson<TResponse, TBody = undefined>(
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE",
  path: string,
  body?: TBody,
  options?: JsonRequestOptions,
) {
  const headers = buildHeaders(
    options,
    body !== undefined ? "application/json" : undefined,
  );
  const context = getRequestContext(headers);
  const finishWrite = method === "GET" ? () => {} : context.beginWrite();
  const requestConfig: AxiosRequestConfig<TBody> = {
    data: body,
    headers,
    method,
    url: path,
    withCredentials: options?.withCredentials,
    signal: options?.signal,
  };

  try {
    const response = await apiClient.request<TResponse>(requestConfig);
    if (method === "GET") context.assertCurrentRead();

    return response.data;
  } catch (error) {
    const apiError = await toApiError(
      error,
      options?.handleGlobalAuthFailure !== false,
      context.isCurrent,
    );

    if (apiError.status === 401) {
      options?.onUnauthorized?.();
    }

    if (
      method !== "GET" &&
      context.isCurrentSession() &&
      !options?.suppressWriteErrorNotification &&
      !(options?.suppressNetworkWriteNotification && apiError.isNetworkError)
    ) {
      notifyApiWriteError(apiError);
    }

    throw apiError;
  } finally {
    finishWrite();
  }
}

async function requestFormData<TResponse>(
  method: "POST" | "PATCH",
  path: string,
  body: FormData,
  options?: JsonRequestOptions,
) {
  const headers = buildHeaders(options);
  const context = getRequestContext(headers);
  const finishWrite = context.beginWrite();
  try {
    const response = await apiClient.request<TResponse>({
      data: body,
      headers,
      method,
      signal: options?.signal,
      url: path,
    });

    return response.data;
  } catch (error) {
    if (axios.isCancel(error)) throw error;
    const apiError = await toApiError(
      error,
      options?.handleGlobalAuthFailure !== false,
      context.isCurrent,
    );
    if (apiError.status === 401) {
      options?.onUnauthorized?.();
    }
    if (context.isCurrentSession() && !options?.suppressWriteErrorNotification) notifyApiWriteError(apiError);
    throw apiError;
  } finally {
    finishWrite();
  }
}

export function getJson<TResponse>(path: string, options?: JsonRequestOptions) {
  return requestJson<TResponse>("GET", path, undefined, options);
}

export function postJson<TResponse, TBody>(
  path: string,
  body: TBody,
  options?: JsonRequestOptions,
) {
  return requestJson<TResponse, TBody>("POST", path, body, options);
}

export function putJson<TResponse, TBody>(
  path: string,
  body: TBody,
  options?: JsonRequestOptions,
) {
  return requestJson<TResponse, TBody>("PUT", path, body, options);
}

export function patchJson<TResponse, TBody>(
  path: string,
  body: TBody,
  options?: JsonRequestOptions,
) {
  return requestJson<TResponse, TBody>("PATCH", path, body, options);
}

export function deleteJson<TResponse>(
  path: string,
  options?: JsonRequestOptions,
) {
  return requestJson<TResponse>("DELETE", path, undefined, options);
}

export function postFormData<TResponse>(
  path: string,
  body: FormData,
  options?: JsonRequestOptions,
) {
  return requestFormData<TResponse>("POST", path, body, options);
}

export function patchFormData<TResponse>(
  path: string,
  body: FormData,
  options?: JsonRequestOptions,
) {
  return requestFormData<TResponse>("PATCH", path, body, options);
}

export async function getBlob(
  path: string,
  options?: BlobRequestOptions,
): Promise<{ blob: Blob; filename: string | null }> {
  const headers = buildHeaders(options);
  const context = getRequestContext(headers);
  try {
    const response = await apiClient.get<Blob>(path, {
      headers: {
        ...headers,
        Accept: options?.accept ?? "*/*",
      },
      responseType: "blob",
      signal: options?.signal,
    });

    const contentDisposition = response.headers["content-disposition"];
    const filename = getFilenameFromContentDisposition(contentDisposition);

    if (options?.accept === "application/pdf") {
      await assertPdfBlob(response.data);
    }
    context.assertCurrentRead();

    return {
      blob: response.data,
      filename,
    };
  } catch (error) {
    throw await toApiError(error, options?.handleGlobalAuthFailure !== false, context.isCurrent);
  }
}

async function assertPdfBlob(blob: Blob) {
  const signature = new TextDecoder("ascii").decode(
    await blob.slice(0, 5).arrayBuffer(),
  );

  if (signature !== "%PDF-") {
    throw new ApiError(
      "El servidor no entregó un PDF válido. Intenta nuevamente después de actualizar el servicio.",
      502,
      { contentType: blob.type, signature },
      {
        kind: "server",
        userMessage:
          "El servidor no entregó un PDF válido. Intenta nuevamente después de actualizar el servicio.",
      },
    );
  }
}

function getFilenameFromContentDisposition(contentDisposition?: string) {
  const filenameMatch = contentDisposition?.match(/filename="?([^"]+)"?/);

  return filenameMatch?.[1] ?? null;
}
