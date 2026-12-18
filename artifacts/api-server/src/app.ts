import express, { type Express } from "express";
import cors from "cors";
import pinoHttp from "pino-http";
import router from "./routes";
import { logger } from "./lib/logger";
import { clerkMiddleware } from "@clerk/express";
import { publishableKeyFromHost } from "@clerk/shared/keys";
import { tutorialWriteGuard } from "./middlewares/tutorial";
import { CLERK_PROXY_PATH, clerkProxyMiddleware, getClerkProxyHost } from "./middlewares/clerkProxyMiddleware";

const app: Express = express();

// Requests arrive through one reverse proxy; trust its X-Forwarded-For so req.ip
// (and the reset-request rate limiter) sees the real client address.
app.set("trust proxy", 1);

app.use(
  pinoHttp({
    logger,
    serializers: {
      req(req) {
        return {
          id: req.id,
          method: req.method,
          url: req.url?.split("?")[0],
        };
      },
      res(res) {
        return {
          statusCode: res.statusCode,
        };
      },
    },
  }),
);
app.use(CLERK_PROXY_PATH, clerkProxyMiddleware());
app.use(cors({ origin: false }));
// User import files and images are larger than normal requests and use their own limits.
app.use("/api/admin/import-users", express.json({ limit: "2mb" }));
app.use(["/api/admin/systems/:id/preview", "/api/admin/systems/:id/icon"], express.json({ limit: "1mb" }));
app.use("/api/manage/announcements", express.json({ limit: "1mb" }));
// The hourly development check sends up to 100 diary entries at once.
app.use("/api/integration/dev-diaries", express.json({ limit: "512kb" }));
app.use(express.json({ limit: "16kb" }));
app.use(express.urlencoded({ extended: true }));
app.use(clerkMiddleware((req) => ({
  publishableKey: publishableKeyFromHost(
    getClerkProxyHost(req) ?? "",
    process.env.CLERK_PUBLISHABLE_KEY,
  ),
})));
// While a tutorial lesson runs in this browser, refuse writes that slipped past its sandbox.
app.use("/api", tutorialWriteGuard);
app.use("/api", router);
app.use(((err, req, res, _next) => {
  req.log.error({ errorType: err?.name }, "Request failed");
  res.status(500).json({ error: "Unable to complete the request. Please try again." });
}) as express.ErrorRequestHandler);

export default app;
