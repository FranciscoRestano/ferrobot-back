import { Router } from "express";
import { agentRouter } from "../modules/ferreteria-agent/agent.routes";

export const apiRouter = Router();

apiRouter.use(agentRouter);
