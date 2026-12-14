import type { RequestHandler } from "express";

export const requestLogger: RequestHandler = (req, res, next) => {
  const startedAt = performance.now();

  res.on("finish", () => {
    const durationMs = Math.round(performance.now() - startedAt);
    const cleanUrl = (req.originalUrl || req.url).split("?")[0] ?? "/";
    const userTag = req.user ? ` user=${req.user.id}(${req.user.rol})` : "";
    console.log(
      `[HTTP] ${req.method} ${cleanUrl} ${res.statusCode} ${durationMs}ms${userTag}`
    );
  });

  next();
};
