import { Router, type IRouter } from "express";
import accountRecoveryRouter from "./account-recovery";
import healthRouter from "./health";
import departmentsRouter from "./departments";
import accountsRouter from "./accounts";
import systemsRouter from "./systems";
import homepagePreferencesRouter from "./homepage-preferences";
import oidcRouter from "./oidc";
import importRouter from "./import";
import signInRouter from "./sign-in";
import accountRouter from "./account";
import accessRequestsRouter from "./access-requests";
import presenceRouter from "./presence";
import auditRouter from "./audit";
import announcementsRouter from "./announcements";
import integrationRouter from "./integration";

import loginTrackingRouter from "./login-tracking";
import { createSystemNavigationRouter } from "./system-navigation";
import { requireAccount } from "../middlewares/auth";
import { loadNavigationSystems } from "../lib/system-navigation-store";

const router: IRouter = Router();

router.use(healthRouter);
router.use(loginTrackingRouter);
router.use(accountsRouter);
router.use(departmentsRouter);
router.use(accountRecoveryRouter);
router.use(systemsRouter);
router.use(homepagePreferencesRouter);
router.use(createSystemNavigationRouter({ requireAccount, loadSystems: loadNavigationSystems }));
router.use(oidcRouter);
router.use(importRouter);
router.use(signInRouter);
router.use(accountRouter);
router.use(accessRequestsRouter);
router.use(presenceRouter);
router.use(auditRouter);
router.use(announcementsRouter);
router.use(integrationRouter);

export default router;
