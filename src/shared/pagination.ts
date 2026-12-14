export interface PaginationParams {
  page: number;
  limit: number;
  offset: number;
}

export function parsePagination(
  rawPage?: number,
  rawLimit?: number,
  maxLimit = 100,
  defaultLimit = 25
): PaginationParams {
  const page =
    typeof rawPage === "number" && Number.isFinite(rawPage) && rawPage >= 1
      ? Math.floor(rawPage)
      : 1;

  const limitCandidate =
    typeof rawLimit === "number" && Number.isFinite(rawLimit) && rawLimit >= 1
      ? Math.floor(rawLimit)
      : defaultLimit;

  const limit = Math.min(limitCandidate, maxLimit);
  const offset = (page - 1) * limit;

  return { page, limit, offset };
}
