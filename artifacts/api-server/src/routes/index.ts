import workspaceRouter from "./workspace";
import foxyRouter from "./foxy";
import { Router, type IRouter } from "express";
import healthRouter from "./health";
import scansRouter from "./scans";
import githubRouter from "./github";
import githubAppRouter from "./githubApp";
import githubWebhookRouter from "./githubWebhook";
import badgeRouter from "./badge";
import protectionRouter from "./protection";
import adminRouter from "./admin";
import dodoRouter from "./dodo";
import auditRouter from "./audit";

const router: IRouter = Router();

router.use(healthRouter);
router.use(foxyRouter);
router.use(scansRouter);
router.use(githubRouter);
router.use(githubAppRouter);
router.use(githubWebhookRouter);
router.use(badgeRouter);
router.use(protectionRouter);
router.use(workspaceRouter);
router.use(adminRouter);
router.use(dodoRouter);
router.use(auditRouter);

export default router;
