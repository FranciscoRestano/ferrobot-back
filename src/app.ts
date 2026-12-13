import cors from "cors";
import express from "express";
import { env } from "./config/env";
import { errorHandler } from "./middlewares/error-handler";
import { apiRouter } from "./routes";

export const app = express();

app.disable("x-powered-by");
app.use(cors());
app.use(express.json({ limit: env.jsonBodyLimit }));
app.use(apiRouter);
app.use(errorHandler);

export default app;
