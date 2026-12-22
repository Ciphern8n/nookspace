import { api, withNetworkRetry } from "./client";

export async function fetcher<T>(url: string): Promise<T> {
  const response = await withNetworkRetry(() => api.get<T>(url));
  return response.data;
}
