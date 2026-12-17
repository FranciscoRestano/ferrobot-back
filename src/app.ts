import cors, { type CorsOptions } from "cors";
import express from "express";
import helmet from "helmet";
import { env } from "./config/env";
import { errorHandler } from "./middlewares/error-handler";
import { notFoundHandler } from "./middlewares/not-found";
import { globalRateLimiter } from "./middlewares/rate-limit";
import { requestLogger } from "./middlewares/request-logger";
import { apiRouter } from "./routes";
import { ForbiddenError } from "./shared/errors";

export const app = express();

if (env.trustProxy) {
  app.set("trust proxy", 1);
}
app.disable("x-powered-by");
app.set("etag", false);

app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'none'"],
        frameAncestors: ["'none'"],
      },
    },
    crossOriginResourcePolicy: { policy: "same-site" },
    referrerPolicy: { policy: "no-referrer" },
  })
);

const corsOptions: CorsOptions = {
  origin(origin, callback) {
    // Permitir clientes sin header Origin (curl, scripts locales, healthchecks).
    if (!origin) {
      callback(null, true);
      return;
    }
    if (env.corsOrigins.includes(origin)) {
      callback(null, true);
      return;
    }
    callback(new ForbiddenError(`Origen no permitido por CORS: ${origin}`));
  },
  credentials: true,
  methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization"],
  maxAge: 600,
};

app.use(cors(corsOptions));
app.use(express.json({ limit: env.jsonBodyLimit }));
app.use(requestLogger);
app.use("/api", (_req, res, next) => {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Pragma", "no-cache");
  next();
});
app.use("/api", globalRateLimiter);
app.use(apiRouter);
app.use(notFoundHandler);
app.use(errorHandler);

export default app;
