import { Router, type IRouter } from "express";
import healthRouter from "./health";
import accountsRouter from "./accounts";
import systemsRouter from "./systems";
import oidcRouter from "./oidc";
import importRouter from "./import";
import signInRouter from "./sign-in";

const router: IRouter = Router();

router.use(healthRouter);
router.use(accountsRouter);
router.use(systemsRouter);
router.use(oidcRouter);
router.use(importRouter);
router.use(signInRouter);

export default router;
